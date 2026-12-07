'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const vm = require('node:vm');
const { compiledRegistration, patchListContextMenu, patchInitialPersistentHover, patchSourceLists, patchJavaDefinitionPreview,
  patchJavaDefinitionFailureMessage } = require('../desktop/patch-workbench.cjs');
const { patchBreakpointGutter, glyphClass: javaGutterRunClass } = require('../desktop/java-gutter-breakpoints.cjs');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { parseDataSourceSnippet } = require('../src/db/datagrip-project-files');
const { createDataSourceTemplates } = require('../src/db/data-source-templates');
const { registerDataGripFileScopes, COMMANDS: fileScopeCommands } = require('../src/db/scopes-vscode');

test('IntelliJ Find in Files previews bounded workspace matches and carries masks into Find', async () => {
  const searches = [], opened = [];
  const resource = { scheme: 'file', path: '/project/src/Worker.java', toString: () => 'file:///project/src/Worker.java' };
  const workbench = createWorkbench('intellij', false, 1, [], {
    workspaceFolders: [{ uri: { scheme: 'file', path: '/project', toString: () => 'file:///project' } }],
    searchService: { async textSearch(query, token) {
      searches.push([query, token]);
      return { limitHit: false, results: [{ resource, results: [{ previewText: 'return answer();',
        rangeLocations: [{ source: { startLineNumber: 3, startColumn: 8 } }] }] }] };
    } },
    externalCommands: {
      'workbench.action.findInFiles': options => opened.push(['find', options]),
      'vscode.open': (...args) => opened.push(['file', ...args]),
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-find-files-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.findInFilesDialog');
  assert.equal(dialog().attributes.get('aria-label'), 'Find in Files');
  field('Text to find').value = 'answer'; field('Text to find').listeners.get('input')();
  field('File mask').checked = true; field('File mask').listeners.get('change')();
  field('File mask pattern').value = '*.java,!Test*.java';
  field('File mask pattern').listeners.get('input')();
  await new Promise(resolve => setTimeout(resolve, 225)); await flush();
  assert.equal(searches.length, 1);
  assert.equal(searches[0][0].contentPattern.pattern, 'answer');
  assert.deepEqual(Object.keys(searches[0][0].includePattern), ['**/*.java']);
  assert.deepEqual(Object.keys(searches[0][0].excludePattern), ['**/Test*.java']);
  assert.equal(descendants(dialog()).some(element => element.textContent === 'Worker.java:3'), true);
  button('Open in Find Window').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.equal(opened[0][0], 'find');
  assert.equal(opened[0][1].filesToInclude, '*.java');
  assert.equal(opened[0][1].filesToExclude, 'Test*.java');

  await workbench.commands.executeCommand('rocketbrain.desktop.findInFilesDialog');
  field('Text to find').value = 'answer'; field('Text to find').listeners.get('input')();
  await new Promise(resolve => setTimeout(resolve, 225)); await flush();
  descendants(dialog()).find(element => element.className === 'rb-find-files-row').click(); await flush();
  assert.equal(opened[1][0], 'file');
  assert.equal(opened[1][1].path, resource.path);
  assert.equal(opened[1][2].selection.start.line, 2);
});

test('Advanced Settings Find / Replace limit stages changes and caps the Find in Files preview', async () => {
  const key = 'rocketbrain.workbench.findPreviewMaxResults';
  const label = 'Maximum number of results to show in Find in Files/Show Usages preview';
  const user = new Map(), searches = [];
  const resource = { scheme: 'file', path: '/project/src/Worker.java',
    toString: () => 'file:///project/src/Worker.java' };
  const workbench = createWorkbench('intellij', false, 1, [], {
    configurationService: {
      keys: () => ({default: [key]}),
      inspect: selected => selected === key ? {defaultValue: 100, userValue: user.get(key)} : {},
      getValue: selected => selected === key ? user.get(key) ?? 100 : undefined,
      async updateValue(selected, value) {user.set(selected, value);},
    },
    workspaceFolders: [{uri: {scheme: 'file', path: '/project'}}],
    searchService: {async textSearch(query) {
      searches.push(query);
      return {limitHit: true, results: [{resource, results: [{previewText: 'needle',
        rangeLocations: Array.from({length: 25}, (_, index) => ({
          source: {startLineNumber: index + 1, startColumn: 1}
        }))}]}]};
    }},
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const settingsDialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const setting = () => descendants(settingsDialog()).find(element => element.attributes.get('aria-label') === label);
  const button = text => descendants(settingsDialog()).find(element => element.tag === 'button' && element.textContent === text);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', {page: 'advanced-settings'});
  assert.deepEqual(descendants(settingsDialog()).filter(element => element.className === 'rb-settings-section-heading')
    .map(element => element.textContent), ['Editor Tabs', 'Find / Replace']);
  setting().value = '15'; setting().listeners.get('input')();
  button('Cancel').click();
  assert.equal(user.has(key), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', {page: 'advanced-settings'});
  assert.equal(setting().value, '100');
  setting().value = '20.5'; setting().listeners.get('input')();
  button('Apply').click(); await flush();
  assert.equal(user.has(key), false);
  setting().value = '20'; setting().listeners.get('input')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(user.get(key), 20);
  button('Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.findInFilesDialog');
  const findDialog = workbench.root.querySelector('.rb-find-files-backdrop').children[0];
  const searchInput = descendants(findDialog).find(element => element.attributes.get('aria-label') === 'Text to find');
  searchInput.value = 'needle'; searchInput.listeners.get('input')();
  await new Promise(resolve => setTimeout(resolve, 225)); await flush();
  assert.equal(searches[0].maxResults, 21);
  assert.equal(descendants(findDialog).filter(element => element.className === 'rb-find-files-row').length, 20);
  assert.ok(descendants(findDialog).some(element => element.className === 'rb-find-files-status' &&
    element.textContent === '20+ matching lines'));
});

test('IntelliJ Find preview uses each folder’s configured excludes, ignore files, encoding, and symlinks', async () => {
  const searches = [];
  const workbench = createWorkbench('intellij', false, 1, [], {
    workspaceFolders: [
      { uri: { scheme: 'file', path: '/project-one' } },
      { uri: { scheme: 'file', path: '/project-two' } },
    ],
    folderConfigurations: {
      '/project-one': { files: { exclude: { '**/generated/**': true, '**/shared/**': false }, encoding: 'utf8' },
        search: { exclude: { '**/shared/**': true, '**/scratch/**': true }, useIgnoreFiles: true,
          useGlobalIgnoreFiles: false, useParentIgnoreFiles: true, followSymlinks: true } },
      '/project-two': { files: { exclude: { '**/vendor/**': true }, encoding: 'utf16le' },
        search: { useIgnoreFiles: false, useGlobalIgnoreFiles: true,
          useParentIgnoreFiles: false, followSymlinks: false } },
    },
    searchService: { async textSearch(query) { searches.push(query); return { results: [], limitHit: false }; } },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-find-files-backdrop')?.children[0];
  await workbench.commands.executeCommand('rocketbrain.desktop.findInFilesDialog');
  const searchInput = descendants(dialog()).find(element => element.attributes.get('aria-label') === 'Text to find');
  searchInput.value = 'needle'; searchInput.listeners.get('input')();
  await new Promise(resolve => setTimeout(resolve, 225)); await flush();
  assert.equal(searches.length, 1);
  assert.equal(searches[0].folderQueries.length, 2);
  assert.deepEqual({ ...searches[0].folderQueries[0].excludePattern[0].pattern }, {
    '**/generated/**': true, '**/shared/**': true, '**/scratch/**': true,
  });
  assert.equal(searches[0].folderQueries[0].fileEncoding, 'utf8');
  assert.equal(searches[0].folderQueries[0].disregardIgnoreFiles, false);
  assert.equal(searches[0].folderQueries[0].disregardGlobalIgnoreFiles, true);
  assert.equal(searches[0].folderQueries[0].disregardParentIgnoreFiles, false);
  assert.equal(searches[0].folderQueries[0].ignoreSymlinks, false);
  assert.deepEqual({ ...searches[0].folderQueries[1].excludePattern[0].pattern }, { '**/vendor/**': true });
  assert.equal(searches[0].folderQueries[1].fileEncoding, 'utf16le');
  assert.equal(searches[0].folderQueries[1].disregardIgnoreFiles, true);
  assert.equal(searches[0].folderQueries[1].disregardGlobalIgnoreFiles, false);
  assert.equal(searches[0].folderQueries[1].disregardParentIgnoreFiles, true);
  assert.equal(searches[0].folderQueries[1].ignoreSymlinks, true);
});

test('IntelliJ Replace in Files cancels invalid masks and transfers replacement for review', async () => {
  const opened = [], searches = [];
  const searchView = { searchAndReplaceWidget: {
    toggleReplace(value) { opened.push(['replace-visible', value]); },
    focus() { opened.push(['focus']); },
  }, setSearchParameters(options) { opened.push(['parameters', options]); },
  toggleQueryDetails(moveFocus, show) { opened.push(['details', moveFocus, show]); } };
  const workbench = createWorkbench('intellij', false, 1, [], {
    workspaceFolders: [{ uri: { scheme: 'file', path: '/project' } }],
    searchService: { async textSearch(query) { searches.push(query); return { results: [], limitHit: false }; } },
    searchView,
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-find-files-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.replaceInFilesDialog');
  field('Text to find').value = 'old'; field('Text to find').listeners.get('input')();
  field('Replace with').value = 'new';
  field('File mask').checked = true; field('File mask').listeners.get('change')();
  field('File mask pattern').value = '../*.java'; field('File mask pattern').listeners.get('input')();
  await new Promise(resolve => setTimeout(resolve, 225)); await flush();
  assert.equal(searches.length, 0);
  assert.equal(button('Open in Find Window').disabled, true);
  dialog().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(dialog(), undefined);
  assert.equal(opened.length, 0);
  await workbench.commands.executeCommand('rocketbrain.desktop.replaceInFilesDialog');
  field('Text to find').value = 'old'; field('Text to find').listeners.get('input')();
  field('Replace with').value = 'new';
  await new Promise(resolve => setTimeout(resolve, 225)); await flush();
  button('Open in Find Window').click(); await flush();
  assert.deepEqual(opened.map(entry => entry[0]), ['replace-visible', 'parameters', 'details', 'focus']);
  assert.equal(opened[0][1], true);
  assert.equal(opened[1][1].query, 'old');
  assert.equal(opened[1][1].replace, 'new');
  assert.equal(opened[1][1].triggerSearch, true);
  assert.equal(workbench.events.some(event => event[0] === 'command' && event[1] === 'workbench.action.findInFiles'), false);
});

test('IntelliJ Replace in Files preserves replacement across configured Search View and Editor modes', async () => {
  for (const searchMode of ['view', 'newEditor', 'reuseEditor']) {
    const received = [];
    const workbench = createWorkbench('intellij', false, 1, [], {
      searchMode,
      workspaceFolders: [{ uri: { scheme: 'file', path: '/project' } }],
      searchView: { searchAndReplaceWidget: {
        toggleReplace(visible) { received.push(['visible', visible]); },
        focus() { received.push(['focus']); },
      }, setSearchParameters(options) { received.push(['parameters', options]); },
      toggleQueryDetails(_moveFocus, show) { received.push(['details', show]); } },
    });
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    await workbench.commands.executeCommand('rocketbrain.desktop.replaceInFilesDialog');
    const dialog = workbench.root.querySelector('.rb-find-files-backdrop').children[0];
    const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
    field('Text to find').value = 'before'; field('Text to find').listeners.get('input')();
    field('Replace with').value = 'after';
    await new Promise(resolve => setTimeout(resolve, 225)); await flush();
    descendants(dialog).find(element => element.textContent === 'Open in Find Window').click(); await flush();
    assert.equal(received[0][1], true, searchMode);
    assert.equal(received[1][1].replace, 'after', searchMode);
    assert.equal(received[1][1].query, 'before', searchMode);
    assert.equal(workbench.events.some(event => event[0] === 'open-view' && event[1] === 'workbench.view.search'), true, searchMode);
    assert.equal(workbench.events.some(event => event[0] === 'command' && event[1] === 'workbench.action.findInFiles'), false, searchMode);
  }
});

test('DataGrip Find in Files owns the dialog and previews an attached SQL file', async () => {
  const searches = [], opened = [];
  const resource = { scheme: 'file', path: '/project/queries/report.sql',
    toString: () => 'file:///project/queries/report.sql' };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    workspaceFolders: [{ uri: { scheme: 'file', path: '/project' } }],
    searchService: { async textSearch(query) {
      searches.push(query);
      return { limitHit: false, results: [{ resource, results: [{ previewText: 'select name from customer',
        rangeLocations: [{ source: { startLineNumber: 4, startColumn: 8 } }] }] }] };
    } },
    externalCommands: { 'vscode.open': (...args) => opened.push(args) },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-find-files-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  assert.equal(workbench.menus.filter(row => row.id?.id === 'RocketbrainFindMenu' &&
    row.item.command?.id === 'rocketbrain.desktop.findInFilesDialog').length, 2);
  await workbench.commands.executeCommand('rocketbrain.desktop.findInFilesDialog');
  assert.equal(dialog().attributes.get('aria-label'), 'Find in Files');
  assert.equal(field('File mask pattern').placeholder, '*.sql,!generated/**');
  field('Text to find').value = 'customer'; field('Text to find').listeners.get('input')();
  field('File mask').checked = true; field('File mask').listeners.get('change')();
  field('File mask pattern').value = '*.sql'; field('File mask pattern').listeners.get('input')();
  await new Promise(resolve => setTimeout(resolve, 225)); await flush();
  assert.equal(searches.length, 1);
  assert.equal(searches[0].onlyFileScheme, true);
  assert.equal(searches[0].contentPattern.pattern, 'customer');
  assert.deepEqual(Object.keys(searches[0].includePattern), ['**/*.sql']);
  assert.equal(descendants(dialog()).some(element => element.textContent === 'report.sql:4'), true);
  descendants(dialog()).find(element => element.className === 'rb-find-files-row').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.equal(opened[0][0].path, resource.path);
  assert.equal(opened[0][1].selection.start.line, 3);
});

test('DataGrip Replace in Files transfers SQL replacement for review and Escape leaves files untouched', async () => {
  const calls = [];
  const searchView = { searchAndReplaceWidget: {
    toggleReplace(value) { calls.push(['replace-visible', value]); },
    focus() { calls.push(['focus']); },
  }, setSearchParameters(options) { calls.push(['parameters', options]); },
  toggleQueryDetails(moveFocus, show) { calls.push(['details', moveFocus, show]); } };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    workspaceFolders: [{ uri: { scheme: 'file', path: '/project' } }], searchView,
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-find-files-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.replaceInFilesDialog');
  field('Text to find').value = 'old'; field('Text to find').listeners.get('input')();
  field('Replace with').value = 'new';
  field('File mask').checked = true; field('File mask').listeners.get('change')();
  field('File mask pattern').value = '*.sql'; field('File mask pattern').listeners.get('input')();
  dialog().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(dialog(), undefined);
  assert.equal(calls.length, 0);
  await workbench.commands.executeCommand('rocketbrain.desktop.replaceInFilesDialog');
  field('Text to find').value = 'old'; field('Text to find').listeners.get('input')();
  field('Replace with').value = 'new';
  field('File mask').checked = true; field('File mask').listeners.get('change')();
  field('File mask pattern').value = '*.sql'; field('File mask pattern').listeners.get('input')();
  await new Promise(resolve => setTimeout(resolve, 225)); await flush();
  button('Open in Find Window').click(); await flush();
  assert.deepEqual(calls.map(row => row[0]), ['replace-visible', 'parameters', 'details', 'focus']);
  assert.equal(calls[1][1].query, 'old');
  assert.equal(calls[1][1].replace, 'new');
  assert.equal(calls[1][1].filesToInclude, '*.sql');
  assert.equal(workbench.events.some(row => row[0] === 'command' && row[1] === 'workbench.action.replaceInFiles'), false);
});

test('Find in Files reports a project-folder requirement in an empty DataGrip project', async () => {
  let searches = 0;
  const workbench = createWorkbench('datagrip', false, 0, [], {
    workspaceFolders: [], searchService: { async textSearch() { searches++; return { results: [] }; } },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.findInFilesDialog');
  const dialog = workbench.root.querySelector('.rb-find-files-backdrop')?.children[0];
  assert.ok(dialog);
  assert.equal(descendants(dialog).find(element => element.className === 'rb-find-files-status').textContent,
    'Open or attach a local project folder to search files.');
  assert.equal(descendants(dialog).find(element => element.textContent === 'Open in Find Window').disabled, true);
  assert.equal(searches, 0);
});

const dataSourcesBackdrop = workbench => workbench.auxiliaryWindows
  .map(window => window.container.querySelector('.rb-datasources-backdrop')).find(Boolean);

const exclusiveNativeCommands = [
  'workbench.action.showCommands', 'workbench.view.extensions', 'workbench.extensions.installExtension',
  'workbench.action.chat.open', 'inlineChat.start', 'workbench.action.openWalkthrough',
  'workbench.action.remote.showMenu', 'workbench.userDataSync.actions.turnOn', 'workbench.mcp.listServer',
];

test('Create Test modal previews selections and cancels without apply before a fresh creation', async () => {
  const calls = [];
  let failApply = true;
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.createTest.preview': value => {
      calls.push(['preview', value.selection]);
      return { target: 'C:\\project\\src\\test\\java\\WorkerTest.java', content: value.selection.methods.join(',') };
    },
    'rocketbrain.java.createTest.apply': value => {
      calls.push(['apply', value.selection]);
      if (failApply) throw Error('The imported test project changed.');
      return { target: 'C:\\project\\src\\test\\java\\WorkerTest.java' };
    },
    'rocketbrain.java.createTest.cancel': value => calls.push(['cancel', value.session]),
  } });
  const request = { session: '00000000-0000-4000-8000-000000000001', sourceClass: 'Worker',
    sourcePackage: 'demo', className: 'WorkerTest', destinationPackage: 'demo', library: 'JUnit 5',
    libraries: ['JUnit 5', 'TestNG'],
    methods: [{ id: 'work', label: 'work' }, { id: 'count', label: 'count' }] };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-create-test-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.createTestDialog', request);
  await flush();
  assert.equal(dialog().attributes.get('aria-modal'), 'true');
  assert.equal(find(element => element.className === 'rb-create-test-preview').textContent, 'work,count');
  dialog().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal((await pending).status, 'cancelled');
  assert.equal(calls.some(call => call[0] === 'apply'), false);
  assert.equal(calls.filter(call => call[0] === 'cancel').length, 1);
  pending = workbench.commands.executeCommand('rocketbrain.desktop.createTestDialog', request);
  await flush();
  const library = find(element => element.attributes.get('aria-label') === 'Testing library');
  assert.equal(library.value, 'JUnit 5');
  library.value = 'TestNG'; library.listeners.get('change')();
  await flush();
  const inputs = descendants(dialog()).filter(element => element.tag === 'input');
  assert.equal(inputs.length, 6);
  inputs[4].checked = false;
  inputs[4].listeners.get('change')();
  await flush();
  assert.equal(find(element => element.className === 'rb-create-test-preview').textContent, 'count');
  find(element => element.tag === 'button' && element.textContent === 'OK').click();
  await flush();
  assert.match(find(element => element.className === 'rb-create-test-status').textContent,
    /The imported test project changed\./);
  assert.ok(dialog(), 'an apply error keeps the dialog open for review or cancellation');
  failApply = false;
  find(element => element.tag === 'button' && element.textContent === 'OK').click();
  assert.equal((await pending).status, 'created');
  assert.deepEqual(calls.filter(call => call[0] === 'apply')[0][1].methods, ['count']);
  assert.equal(calls.filter(call => call[0] === 'apply')[0][1].library, 'TestNG');
  assert.equal(dialog(), undefined);
});

test('Confirm Drop keeps an editable SQL preview and separates cancel, console, and OK actions', async () => {
  const workbench = createWorkbench('datagrip');
  const request = { schema: 'app', name: 'orders', kind: 'table', provider: 'mysql', sql: 'DROP TABLE `orders`;' };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-confirm-drop-backdrop')?.children[0];
  const find = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.confirmDropDialog', request);
  await flush();
  assert.equal(dialog().attributes.get('aria-modal'), 'true');
  assert.equal(find('Preview SQL').value, 'DROP TABLE `orders`;');
  find('Qualify objects with schema names').value = 'always';
  find('Qualify objects with schema names').listeners.get('change')();
  find('Use IF EXISTS syntax').checked = true;
  find('Use IF EXISTS syntax').listeners.get('change')();
  assert.equal(find('Preview SQL').value, 'DROP TABLE IF EXISTS `app`.`orders`;');
  button('Open query in console').click();
  let outcome = await pending;
  assert.equal(outcome.action, 'console');
  assert.equal(outcome.sql, 'DROP TABLE IF EXISTS `app`.`orders`;');
  assert.equal(dialog(), undefined);
  pending = workbench.commands.executeCommand('rocketbrain.desktop.confirmDropDialog', request);
  await flush();
  find('Preview SQL').value = 'DROP TABLE `orders`;';
  button('OK').click();
  outcome = await pending;
  assert.equal(outcome.action, 'ok');
  assert.equal(outcome.sql, 'DROP TABLE `orders`;');
  pending = workbench.commands.executeCommand('rocketbrain.desktop.confirmDropDialog', request);
  await flush();
  dialog().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal((await pending).action, 'cancel');
});

test('Confirm Drop reviews a selected table and view in one preview without changing the single-object dialog', async () => {
  const workbench = createWorkbench('datagrip');
  const targets = [{ schema: 'app', name: 'orders', kind: 'table' },
    { schema: 'app', name: 'orders_view', kind: 'view' }];
  const request = { targets, provider: 'mysql', sql: 'DROP TABLE `orders`;\nDROP VIEW `orders_view`;' };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-confirm-drop-backdrop')?.children[0];
  const find = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.confirmDropDialog', request);
  await flush();
  assert.match(descendants(dialog()).find(element =>
    element.className === 'rb-confirm-drop-object')?.textContent || '', /2 objects/);
  assert.equal(find('Preview SQL').value, request.sql);
  find('Qualify objects with schema names').value = 'always';
  find('Qualify objects with schema names').listeners.get('change')();
  find('Use IF EXISTS syntax').checked = true;
  find('Use IF EXISTS syntax').listeners.get('change')();
  assert.equal(find('Preview SQL').value,
    'DROP TABLE IF EXISTS `app`.`orders`;\nDROP VIEW IF EXISTS `app`.`orders_view`;');
  button('Open query in console').click();
  assert.equal((await pending).action, 'console');
  pending = workbench.commands.executeCommand('rocketbrain.desktop.confirmDropDialog', request);
  await flush();
  button('Cancel').click();
  assert.equal((await pending).action, 'cancel');
});

test('Create Database and View dialogs expose Name, Source Text, editable Preview, and cancel or OK', async () => {
  const workbench = createWorkbench('datagrip');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-create-db-backdrop')?.children[0];
  const find = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.createDatabaseObjectDialog',
    { kind: 'database', schema: 'app', provider: 'mysql/mariadb' });
  await flush();
  assert.equal(dialog().attributes.get('aria-label'), 'Create Database');
  assert.equal(button('OK').disabled, true);
  find('Name').value = 'reporting'; find('Name').listeners.get('input')();
  assert.equal(find('Preview SQL').value, 'CREATE DATABASE `reporting`;');
  find('Preview SQL').value = 'CREATE DATABASE `reporting` ;';
  button('OK').click();
  const created = await pending;
  assert.equal(created.action, 'ok');
  assert.equal(created.name, 'reporting');
  assert.equal(created.sourceText, '');
  assert.equal(created.sql, 'CREATE DATABASE `reporting` ;');
  pending = workbench.commands.executeCommand('rocketbrain.desktop.createDatabaseObjectDialog',
    { kind: 'view', schema: 'app', provider: 'mysql/mariadb' });
  await flush();
  find('Name').value = 'report_view'; find('Name').listeners.get('input')();
  find('Source Text').value = 'SELECT id FROM orders'; find('Source Text').listeners.get('input')();
  assert.equal(find('Preview SQL').value, 'CREATE VIEW `app`.`report_view` AS\nSELECT id FROM orders');
  dialog().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal((await pending).action, 'cancel');
});

test('Execute Routine dialog binds typed inputs, SQL NULL, read-only SQL preview, and cancellation', async () => {
  const workbench = createWorkbench('datagrip');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-execute-routine-backdrop')?.children[0];
  const find = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const request = { object: { schema: 'app', name: 'total', kind: 'function' },
    parameters: [{ name: 'amount', mode: 'IN', type: 'BIGINT', kind: 'integer' },
      { name: 'adjustment', mode: 'IN', type: 'DECIMAL(10,2)', kind: 'decimal' }],
    returns: { type: 'BIGINT', kind: 'integer' }, account: 'user@localhost',
    sql: 'SELECT `app`.`total`(?, ?) AS return_value' };
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.executeRoutineDialog', request);
  await flush();
  assert.equal(dialog().attributes.get('aria-modal'), 'true');
  assert.equal(find('SQL Preview').readOnly, true);
  assert.equal(find('SQL Preview').value, request.sql);
  button('Cancel').click();
  assert.equal((await pending).action, 'cancel');
  pending = workbench.commands.executeCommand('rocketbrain.desktop.executeRoutineDialog', request);
  await flush();
  find('Value for amount').value = '9007199254740993';
  find('SQL NULL for adjustment').checked = true;
  find('SQL NULL for adjustment').listeners.get('change')();
  assert.equal(find('Value for adjustment').disabled, true);
  button('OK').click();
  const response = await pending;
  assert.equal(response.action, 'ok');
  assert.equal(response.inputs[0].kind, 'integer');
  assert.equal(response.inputs[0].value, '9007199254740993');
  assert.equal(response.inputs[1].kind, 'null');
  assert.equal(response.sql, request.sql);
  pending = workbench.commands.executeCommand('rocketbrain.desktop.executeRoutineDialog', request);
  await flush();
  dialog().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal((await pending).action, 'cancel');
});

test('list context menus keep Shift+F10 and let chords with other modifiers reach the IDE', () => {
  for (const compiled of [false, true]) {
    const sample = compiled
      ? '.filter(r=>o=r.keyCode===58||r.shiftKey&&r.keyCode===68).filter(r=>r.keyCode===58||r.shiftKey&&r.keyCode===68)'
      : '.filter(e => didJustPressContextMenuKey = e.keyCode === KeyCode.ContextMenu || (e.shiftKey && e.keyCode === KeyCode.F10))' +
        '.filter(e => e.keyCode === KeyCode.ContextMenu || (e.shiftKey && e.keyCode === KeyCode.F10))';
    const result = patchListContextMenu(sample, compiled);
    assert.equal([...result.matchAll(/!\w+\.ctrlKey\s*&&\s*!\w+\.altKey\s*&&\s*!\w+\.metaKey/g)].length, 2);
    assert.throws(() => patchListContextMenu(result, compiled), /insertion point/);
  }
});

test('only the Java intention action list opens its hover on initial focus', () => {
  const source = 'private _focusCheckedOrFirst(): void {\n\t\tconst suppressHover = this._suppressHover;\n\t\tthis._suppressHover = true;';
  const compiled = '_focusCheckedOrFirst(){let e=this._suppressHover;this._suppressHover=!0;try{let t=this._initialFocusItemId;';
  for (const [sample, minified] of [[source, false], [compiled, true]]) {
    const patched = patchInitialPersistentHover(sample, minified);
    assert.match(patched, /persistentHover.*className.*rb-intention-actions/);
    assert.throws(() => patchInitialPersistentHover(patched, minified), /insertion point/);
  }
});

test('source patch keeps list context keys and ActionList initial hover in their own files', () => {
  const listSource = '.filter(e => didJustPressContextMenuKey = e.keyCode === KeyCode.ContextMenu || (e.shiftKey && e.keyCode === KeyCode.F10))' +
    '.filter(e => e.keyCode === KeyCode.ContextMenu || (e.shiftKey && e.keyCode === KeyCode.F10))';
  const actionListSource = 'private _focusCheckedOrFirst(): void {\n\t\tconst suppressHover = this._suppressHover;\n\t\tthis._suppressHover = true;';
  const { listPatched, actionListPatched } = patchSourceLists(listSource, actionListSource);
  assert.match(listPatched, /!e\.ctrlKey && !e\.altKey && !e\.metaKey/);
  assert.doesNotMatch(listPatched, /rb-intention-actions/);
  assert.match(actionListPatched, /rb-intention-actions/);
  assert.doesNotMatch(actionListPatched, /KeyCode\.F10/);
});

test('DataGrip table opens on a double click in Database Explorer only', async () => {
  const opened = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    externalCommands: { 'rocketbrain.openSelectedTable': () => opened.push('table') },
  });
  const doubleClick = workbench.root.listeners.get('dblclick');
  const table = { getAttribute: key => key === 'aria-selected' ? 'true' : null,
    querySelector: selector => selector.includes('.codicon-table') ? {} : null };
  const schema = { getAttribute: key => key === 'aria-selected' ? 'true' : null, querySelector: () => null };
  const tableRow = { closest: selector => selector === '.monaco-list-row' ? table : null };
  const schemaRow = { closest: selector => selector === '.monaco-list-row' ? schema : null };
  const disclosure = { closest: selector => selector === '.monaco-list-row' ? table :
    selector.includes('.monaco-tl-twistie') ? {} : null };
  const action = { closest: selector => selector === '.monaco-list-row' ? table :
    selector.includes('.actions') ? {} : null };
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.databases');
  doubleClick({ button: 0, target: tableRow });
  assert.deepEqual(opened, [], 'a non-table row must not open stale table data');
  workbench.updateContext('rocketbrain.databaseObjectDataSelected', true);
  doubleClick({ button: 0, target: schemaRow });
  doubleClick({ button: 0, target: disclosure });
  doubleClick({ button: 0, target: action });
  doubleClick({ button: 2, target: tableRow });
  assert.deepEqual(opened, [], 'non-table rows, disclosures, actions, and other mouse buttons must not open data');
  doubleClick({ button: 0, target: tableRow });
  await flush();
  assert.deepEqual(opened, ['table']);
  const view = { getAttribute: key => key === 'aria-selected' ? 'true' : null,
    querySelector: selector => selector.includes('.codicon-eye') ? {} : null };
  doubleClick({ button: 0, target: { closest: selector => selector === '.monaco-list-row' ? view : null } });
  await flush();
  assert.deepEqual(opened, ['table', 'table'], 'a selected PostgreSQL view uses the same data opening command');
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.project');
  doubleClick({ button: 0, target: tableRow });
  workbench.updateContext('rocketbrain.workspaceMode', 'intellij');
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.databases');
  doubleClick({ button: 0, target: tableRow });
  await flush();
  assert.deepEqual(opened, ['table', 'table'], 'other views and Java mode must not route into the database');
});

test('Java definition hover keeps the link but avoids a second one-word preview when a hover provider exists', () => {
  const compiled = 'this.addDecoration(n,u?new ve().appendCodeblock(p||"",u):void 0)';
  const patched = patchJavaDefinitionPreview(compiled, true);
  assert.match(patched, /p==="java"&&this\.languageFeaturesService\.hoverProvider\.has\(this\.editor\.getModel\(\)\)/);
  assert.match(patched, /:u\?new ve\(\)\.appendCodeblock/);
  assert.throws(() => patchJavaDefinitionPreview(patched, true), /insertion point/);
  const source = "previewValue ? new MarkdownString().appendCodeblock(languageId ? languageId : '', previewValue) : undefined";
  assert.match(patchJavaDefinitionPreview(source), /languageId === 'java'.*hoverProvider\.has/);
});

test('Java Ctrl+click reports an empty definition while other editors keep their native behavior', () => {
  const source = 'new DefinitionAction({ openToSide, openInPeek: canPeek, muteMessage: true }';
  const patchedSource = patchJavaDefinitionFailureMessage(source);
  assert.match(patchedSource, /muteMessage: this\.editor\.getModel\(\)\?\.getLanguageId\(\) !== 'java'/);
  assert.throws(() => patchJavaDefinitionFailureMessage(patchedSource), /insertion point/);
  const compiled = 'return this.editor.setPosition(o),this.editor.invokeWithinContext(t=>{let i=!e&&this.editor.getOption(102)&&!this.isInPeekEditor(t);return new W2({openToSide:e,openInPeek:i,muteMessage:!0},{title:{value:"",original:""},id:"",precondition:void 0}).run(t)})';
  const patched = patchJavaDefinitionFailureMessage(compiled, true);
  const condition = /muteMessage:(this\.editor\.getModel\(\)\?\.getLanguageId\(\)!=="java")/.exec(patched)?.[1];
  assert.ok(condition);
  const value = new Function(`return ${condition}`);
  assert.equal(value.call({editor:{getModel:()=>({getLanguageId:()=> 'java'})}}),false);
  assert.equal(value.call({editor:{getModel:()=>({getLanguageId:()=> 'sql'})}}),true);
  assert.equal(value.call({editor:{getModel:()=>null}}),true);
  assert.throws(() => patchJavaDefinitionFailureMessage(patched, true), /insertion point/);
});

test('pinned breakpoint click patch reserves the Java main glyph and preserves same-line breakpoint input', () => {
  const original = 'if(!o.target.position||!e||o.target.type!==2||o.target.detail.isAfterLines||' +
    '!this.marginFreeFromNonDebugDecorations(o.target.position.lineNumber)&&' +
    '!o.target.element?.className.includes("breakpoint"))return;return true;';
  const patched = patchBreakpointGutter(original,true);
  assert.match(patched,/classList\.contains\("codicon-rocketbrain-java-main"\)/);
  assert.throws(()=>patchBreakpointGutter(patched,true),/unique insertion point/);
  const source='\t\t\t\t|| e.target.detail.isAfterLines\n' +
    '\t\t\t\t|| !this.marginFreeFromNonDebugDecorations(e.target.position.lineNumber)';
  assert.match(patchBreakpointGutter(source),/classList\.contains\('codicon-rocketbrain-java-main'\)/);
  const breakpointInput = new Function('o','e',`return (function(){${patched}}).call({
    marginFreeFromNonDebugDecorations: () => ${JSON.stringify(javaGutterRunClass)}.includes('codicon-')
  });`);
  const click = className => ({target:{position:{lineNumber:5},type:2,detail:{isAfterLines:false},
    element:{className,classList:{contains:name=>className.split(' ').includes(name)}}}});
  assert.equal(breakpointInput(click(`cgmr ${javaGutterRunClass}`),{}),undefined,
    'clicking Run must not add or remove a breakpoint');
  assert.equal(breakpointInput(click('cgmr codicon-debug-breakpoint'),{}),true,
    'the breakpoint lane on the same main line must still reach the debugger');
  assert.equal(breakpointInput(click('cgmr'),{}),true,
    'empty breakpoint space on that line must still add a breakpoint');
});

test('a registered Java main gutter glyph opens Run and Debug at that line without routing breakpoint clicks', async () => {
  const uri = 'file:///C:/project/src/main/java/Example.java';
  const launches = [];
  let onMouseDown, decorations = [];
  const editor = {
    getModel: () => ({ uri: { scheme: 'file', toString: () => uri }, getLanguageId: () => 'java' }),
    onMouseDown(listener) { onMouseDown = listener; return { dispose() { onMouseDown = undefined; } }; },
    onDidChangeModel() { return {dispose() {}}; },
    createDecorationsCollection() { return {set(items) {decorations=items;},clear() {decorations=[];}}; },
  };
  const workbench = createWorkbench('intellij', false, 1, [], {
    activeTextEditorControl: editor,
    externalCommands: { 'rocketbrain.java.gutterLaunch': payload => launches.push(payload) },
  });
  await workbench.commands.executeCommand('rocketbrain.desktop.javaGutterTargets',
    { uri, targets: [{ line: 4, label: 'Example.main()' }], revision: 20 });
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.javaGutterTargets',
    { uri, targets: [], revision: 19 }), false);
  assert.equal(decorations.length,1);
  assert.equal(decorations[0].options.glyphMargin.position,1);
  assert.equal(decorations[0].options.glyphMarginClassName,javaGutterRunClass);
  assert.equal(decorations[0].range.startLineNumber,5);
  let prevented = 0;
  const click = (lineNumber, extra = {}) => onMouseDown({
    target: { type: 2, position: { lineNumber }, detail: { isAfterLines: false },
      element: { className: extra.className || `cgmr ${javaGutterRunClass}`,
        classList: {contains: name =>
          (extra.className || `cgmr ${javaGutterRunClass}`).split(' ').includes(name)} } },
    event: { leftButton: true, rightButton: false, posx: 30, posy: 120,
      preventDefault() { prevented++; }, ...extra },
  });
  click(6);
  click(5, { className: 'breakpoint' });
  click(5, { className: 'cgmr codicon-debug-breakpoint' });
  click(5, { className: 'cgmr' });
  assert.equal(workbench.root.querySelector('.rb-java-gutter-menu'), undefined);
  click(5);
  const menu = workbench.root.querySelector('.rb-java-gutter-menu');
  assert.ok(menu);
  assert.deepEqual(menu.children.map(item => item.textContent),
    ["Run 'Example.main()'", "Debug 'Example.main()'"]);
  assert.equal(prevented, 1);
  menu.children[1].click();
  await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(launches)), [{ uri, line: 4, debug: true }]);
  assert.equal(workbench.root.querySelector('.rb-java-gutter-menu'), undefined);
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  click(5);
  assert.equal(workbench.root.querySelector('.rb-java-gutter-menu'), undefined);
  const restartedRevision=Date.now()*1024+1;
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.javaGutterTargets',
    {uri,targets:[{line:4,label:'Example.main()'}],revision:restartedRevision}),true);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.javaGutterTargets',
    {uri,targets:[],revision:20}),false);
});

test('Java Alt+Enter opens a read-only side preview and Ctrl+Q toggles it without applying actions', async () => {
  const shows = [];
  const actionWidgetService = {
    isVisible: true, getFocusedElement: () => undefined,
    show(...args) { shows.push(args); },
  };
  const model = {
    uri: {toString: () => 'file:///Example.java'},
    getLanguageId: () => 'java',
    getValueInRange: range => { assert.equal(range.startLineNumber, 4); return 'oldCall()'; },
  };
  const workbench = createWorkbench('intellij', false, 1, [], {
    actionWidgetService, activeTextEditorControl: {getModel: () => model},
  });
  const edit = {resource: {toString: () => 'file:///Example.java'}, textEdit: {
    range: {startLineNumber: 4, startColumn: 2, endLineNumber: 4, endColumn: 11}, text: 'newCall()'}};
  const actionItems = [
    {item: {action: {title: 'Replace call', edit: {edits: [edit]}}}},
    {item: {action: {title: 'Run migration', command: {id: 'unsafe.command'}}}},
  ];
  actionWidgetService.show('codeActionWidget', true, actionItems, {}, {}, workbench.root);
  assert.equal(shows.length, 1);
  assert.equal(shows[0][8].persistentHover, true);
  assert.equal(shows[0][8].className, 'rb-intention-actions');
  const editable = shows[0][2][0].hover.content();
  assert.equal(editable.children[2].textContent, 'Before\noldCall()\n\nAfter\nnewCall()');
  const commandOnly = shows[0][2][1].hover.content();
  assert.match(commandOnly.children[1].textContent, /preview is unavailable/i);
  assert.match(commandOnly.children[2].textContent, /also runs a command/i);

  const widget = workbench.root.ownerDocument.createElement('div');
  widget.classList.add('action-widget');
  const list = workbench.root.ownerDocument.createElement('div');
  list.classList.add('actionList');
  widget.append(list);
  workbench.root.append(widget);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.previewIntention'), true);
  assert.equal(widget.classList.contains('rb-intention-preview-hidden'), true);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.previewIntention'), true);
  assert.equal(widget.classList.contains('rb-intention-preview-hidden'), false);
  assert.equal(workbench.events.some(event => event[1] === 'previewSelectedCodeAction'), false);
  actionWidgetService.isVisible = false;
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.previewIntention'), false);
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  actionWidgetService.show('codeActionWidget', true, actionItems, {}, {}, workbench.root);
  assert.equal(shows[1][2], actionItems);
});

test('resolved Java intention edits refresh the preview and cancelled focus cannot redraw an old action', async () => {
  const shows = [];
  const actionWidgetService = {isVisible: true, getFocusedElement: () => undefined, show(...args) { shows.push(args); }};
  const model = {uri: {toString: () => 'file:///Example.java'}, getLanguageId: () => 'java',
    getValueInRange: () => 'before'};
  const workbench = createWorkbench('intellij', false, 1, [], {
    actionWidgetService, activeTextEditorControl: {getModel: () => model},
  });
  const edit = {resource: {toString: () => 'file:///Example.java'}, textEdit: {
    range: {startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 7}, text: 'after'}};
  const pending = [];
  const makeAction = title => ({action: {title}, provider: {resolveCodeAction() {}},
    resolve(token) { return new Promise(resolve => pending.push(() => {
      this.action.edit = {edits: [edit]}; resolve();
    })); }});
  const first = makeAction('First');
  const second = makeAction('Second');
  actionWidgetService.show('codeActionWidget', true, [{item: first}, {item: second}], {onHide() {}}, {}, workbench.root);
  const [, , items, delegate] = shows[0];
  delegate.onFocus(first);
  const stalePanel = items[0].hover.content();
  assert.match(stalePanel.children[1].textContent, /Preparing change preview/);
  delegate.onFocus(second);
  const activePanel = items[1].hover.content();
  pending[0]();
  await flush();
  assert.match(stalePanel.children[1].textContent, /Preparing change preview/);
  pending[1]();
  await flush();
  assert.equal(activePanel.children[2].textContent, 'Before\nbefore\n\nAfter\nafter');
  assert.equal(workbench.events.some(event => event[1] === 'previewSelectedCodeAction'), false);
});

test('compiled desktop file commands resolve native explorer and clipboard services', async () => {
  const editor = { scheme: 'file', fsPath: 'C:\\project\\active file.sql' };
  const selected = { scheme: 'file', fsPath: 'C:\\project\\selected file.dat' };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    activeEditor: { resource: editor },
    selectedFiles: [{ resource: selected, isDirectory: false }]
  });
  await workbench.commands.executeCommand('rocketbrain.desktop.copyActiveFilePath');
  await workbench.commands.executeCommand('rocketbrain.desktop.copySelectedFilePath');
  await workbench.commands.executeCommand('rocketbrain.desktop.copySelectedFileReference');
  assert.deepEqual(JSON.parse(JSON.stringify(workbench.events.at(-1))), ['command', 'rocketbrain.sql.copyFileReferences',
    [{ resource: selected, isDirectory: false }]]);
  await workbench.commands.executeCommand('rocketbrain.desktop.moveSelectedFile');
  assert.deepEqual(workbench.events.filter(event => event[0] === 'clipboard'), [
    ['clipboard', editor.fsPath], ['clipboard', selected.fsPath]
  ]);
  assert.deepEqual(workbench.events.filter(event => event[1] === 'rocketbrain.editor.rememberClipboardText'), [
    ['command', 'rocketbrain.editor.rememberClipboardText', editor.fsPath],
    ['command', 'rocketbrain.editor.rememberClipboardText', selected.fsPath]
  ]);
  assert.deepEqual(workbench.events.at(-1), ['command', 'rocketbrain.sql.moveFile', selected]);
});

test('copy and cut capture the editor text prepared for the Windows clipboard without reading the system clipboard', async () => {
  const selections = [{ startLineNumber: 2 }];
  let readOnly = false;
  const focused = {
    getSelections: () => selections,
    getOption: option => { assert.equal(option, 105); return readOnly; },
    _getViewModel: () => ({
      model: { getEOL: () => '\r\n' },
      getEditorOption: option => { assert.equal(option, 45); return true; },
      getPlainTextToCopy(ranges, fullLine, forceCRLF) {
        assert.equal(ranges, selections);
        assert.equal(fullLine, true);
        assert.equal(forceCRLF, true);
        return { sourceText: ['first span', 'second span'] };
      }
    })
  };
  const workbench = createWorkbench('intellij', false, 1, [], { activeTextEditorControl: focused });
  await flush();
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.copyEditorSelection', false), 'first span\r\nsecond span');
  assert.equal(workbench.events.at(-1)[1], 'editor.action.clipboardCopyAction');
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.copyEditorSelection', true), 'first span\r\nsecond span');
  assert.equal(workbench.events.at(-1)[1], 'editor.action.clipboardCutAction');
  readOnly = true;
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.copyEditorSelection', true), undefined);
});

test('the editor and tool switcher opens the prior editor and cycles while Control remains down', async () => {
  const editor = name => ({ getName: () => name, getDescription: () => 'src', isDisposed: () => false });
  const first = editor('First.java'), second = editor('Second.java');
  const group = { contains: candidate => [first, second].includes(candidate) };
  const workbench = createWorkbench('intellij', false, 1, [], {
    editors: [{ editor: first, groupId: 7 }, { editor: second, groupId: 7 }],
    getGroup: id => id === 7 ? group : undefined
  });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  assert.equal(workbench.picker.title, 'Switch Editor or Tool Window');
  assert.equal(workbench.picker.activeItems[0].label, 'Second.java');
  assert.ok(workbench.picker.items.some(item => item.label === 'Bookmarks'));
  workbench.windowListeners.get('keyup')({ key: 'Control', ctrlKey: false });
  await flush();
  assert.equal(workbench.events.find(item => item[0] === 'open-editor')[1], second);
  assert.equal(workbench.windowListeners.has('keyup'), false);

  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  let consumed = false;
  workbench.windowListeners.get('keydown')({
    key: 'Tab', ctrlKey: true, preventDefault() { consumed = true; }, stopImmediatePropagation() {}
  });
  assert.equal(consumed, true);
  assert.equal(workbench.picker.activeItems[0].label, 'Project');
  workbench.windowListeners.get('keyup')({ key: 'Control', ctrlKey: false });
  await flush();
  assert.deepEqual(workbench.events.at(-1), ['open-container', 'workbench.view.extension.rocketbrain']);
});

test('tool shortcuts focus the last tool and stretch its usable docking edge', async () => {
  const workbench = createWorkbench();
  await flush();
  const sidebar = 'workbench.parts.sidebar', panel = 'workbench.parts.panel';
  workbench.focus(sidebar, 'rocketbrain.project');
  await workbench.commands.executeCommand('rocketbrain.desktop.stretchTool', 'right');
  await workbench.commands.executeCommand('rocketbrain.desktop.stretchTool', 'up');
  assert.deepEqual(workbench.events.filter(item => item[0] === 'resize'), [['resize', sidebar, 40, 0]]);
  await workbench.commands.executeCommand('rocketbrain.desktop.toggleToolWindows');
  workbench.focus('workbench.parts.editor');
  await workbench.commands.executeCommand('rocketbrain.desktop.focusLastTool');
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  workbench.button('Terminal').listeners.get('click')();
  await flush();
  workbench.focus(panel, 'terminal');
  await workbench.commands.executeCommand('rocketbrain.desktop.stretchTool', 'up');
  await workbench.commands.executeCommand('rocketbrain.desktop.stretchTool', 'down');
  assert.deepEqual(workbench.events.filter(item => item[0] === 'resize').slice(-2),
    [['resize', panel, 0, 40], ['resize', panel, 0, -40]]);
});

test('Services tool window targets the Java and Database panels in their respective modes', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const servicesAction = () => workbench.menus.find(row => row.id?.id === 'RocketbrainToolWindowsMenu' &&
    row.item.command?.title === 'Services')?.item.command.id;
  const findUsages = () => workbench.menus.find(row => row.id?.id === 'RocketbrainFindMenu' &&
    row.item.command?.id === 'rocketbrain.java.findUsages');
  assert.ok(findUsages());
  const javaCommand = servicesAction();
  assert.ok(javaCommand);
  await workbench.commands.executeCommand(javaCommand);
  assert.deepEqual(workbench.events.at(-1), ['open-view', 'rocketbrain.java.servicesTool']);
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  await flush();
  assert.equal(findUsages(), undefined);
  const databaseCommand = servicesAction();
  assert.ok(databaseCommand);
  assert.notEqual(databaseCommand, javaCommand);
  await workbench.commands.executeCommand(databaseCommand);
  assert.deepEqual(workbench.events.at(-1), ['open-view', 'rocketbrain.dbServices']);
  workbench.button('Services').click();
  await flush();
  assert.deepEqual(workbench.events.at(-1), ['hidden', true, 'workbench.parts.panel']);
  workbench.button('Services').click();
  await flush();
  assert.deepEqual(workbench.events.at(-1), ['open-view', 'rocketbrain.dbServices']);
});

test('IDEA header gear opens a two-row popup and restores focus on Escape', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const gear = workbench.button('Settings');
  const menu = () => workbench.root.querySelector('.rb-main-gear-menu');
  gear.click(); await flush();
  assert.ok(menu());
  assert.equal(gear.attributes.get('aria-expanded'), 'true');
  assert.equal(workbench.activeElement, menu().children[0]);
  assert.deepEqual(menu().children.map(row => row.textContent), ['Settings…', 'View Mode…']);
  assert.equal(menu().children[1].attributes.get('aria-disabled'), 'true');
  let prevented = false;
  workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() { prevented = true; }, stopPropagation() {} });
  assert.equal(prevented, true);
  assert.equal(menu(), undefined);
  assert.equal(workbench.activeElement, gear);
  assert.equal(gear.attributes.get('aria-expanded'), 'false');
  gear.click(); await flush();
  workbench.documentListeners.get('pointerdown')({ target: workbench.root });
  assert.equal(menu(), undefined, 'an outside click dismisses the popup');
  gear.click(); await flush();
  gear.click(); await flush();
  assert.equal(menu(), undefined, 'clicking the gear again toggles it closed');
  gear.click(); await flush();
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip'); await flush();
  assert.equal(menu(), undefined, 'switching products dismisses the IntelliJ menu');
  gear.click(); await flush();
  assert.ok(workbench.root.querySelector('.rb-settings-backdrop'), 'DataGrip keeps its observed Settings route');
});

test('File, header, native Settings command and Windows shortcut share a staged settings dialog', async () => {
  const writes = [];
  const user = new Map(), workspace = new Map();
  const defaults = new Map([['window.zoomLevel', 0], ['editor.fontSize', 14], ['editor.wordWrap', 'off']]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key), workspaceValue: workspace.get(key) }),
    async updateValue(key, value, target) {
      writes.push([key, value, target]);
      (target === 5 ? workspace : user).set(key, value);
    },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const action = label => find(element => element.tag === 'button' && element.textContent === label);
  const field = label => find(element => element.attributes.get('aria-label') === label);
  assert.ok(workbench.menus.some(row => row.id === 'file' && row.item.command?.id === 'rocketbrain.desktop.settingsDialog'));
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-general' });
  assert.equal(dialog().attributes.get('aria-modal'), 'true');
  assert.equal(field('Font size').value, '14');
  field('Font size').value = '18'; field('Font size').listeners.get('input')();
  assert.equal(action('Apply').disabled, false);
  action('Cancel').click();
  assert.equal(dialog(), undefined);
  assert.deepEqual(writes, []);

  workbench.button('Settings').click();
  await flush();
  const gearMenu = workbench.root.querySelector('.rb-main-gear-menu');
  assert.ok(gearMenu);
  assert.deepEqual(gearMenu.children.map(row => row.textContent), ['Settings…', 'View Mode…']);
  assert.equal(gearMenu.children[1].disabled, true, 'unobserved View Mode destination stays unassigned');
  gearMenu.children[0].click();
  await flush();
  assert.ok(dialog());
  action('General').click();
  field('Font size').value = '16'; field('Font size').listeners.get('input')();
  action('Apply').click(); await flush();
  assert.deepEqual(writes, [['editor.fontSize', 16, 2]]);
  assert.ok(dialog(), 'Apply keeps the dialog open');
  const scope = field('Settings scope'); scope.value = '5'; scope.listeners.get('change')();
  field('Soft wrap').value = 'on'; field('Soft wrap').listeners.get('change')();
  action('OK').click(); await flush();
  assert.deepEqual(writes.at(-1), ['editor.wordWrap', 'on', 5]);
  assert.equal(dialog(), undefined, 'OK closes after a successful write');
  await workbench.commands.executeCommand('workbench.action.openSettings');
  assert.ok(dialog(), 'native Settings command opens the same dialog');
  const search = field('Search settings'); search.value = 'font size'; search.listeners.get('input')();
  assert.ok(action('General'));
  assert.equal(action('Appearance'), undefined);
  action('Cancel').click();
  await workbench.commands.executeCommand('workbench.action.openSettings', '@id:editor.fontSize');
  assert.equal(workbench.activeElement, field('Font size'));
  action('Cancel').click();
});

test('Maven Importing stages JDK and VM options, rejects invalid values, and applies them together', async () => {
  const keys = ['rocketbrain.java.maven.importerJdkSource',
    'rocketbrain.java.maven.importerJavaHome', 'rocketbrain.java.maven.importerVmOptions'];
  const values = new Map([[keys[0], 'engine'], [keys[1], ''], [keys[2], '']]);
  const validated = [], applied = [];
  let valid = false;
  const workbench = createWorkbench('intellij', false, 1, [], {
    configurationService: {
      keys: () => ({ default: keys }),
      inspect: key => ({ defaultValue: values.get(key), userValue: values.get(key) }),
      getValue: key => values.get(key),
      async updateValue() { throw Error('Importer settings must use the batch command.'); },
    },
    externalCommands: {
      'rocketbrain.java.validateMavenImporterRuntime': value => {
        validated.push(value); return valid ? { ok: true } : { ok: false, error: 'Unsupported JDK' };
      },
      'rocketbrain.java.applyMavenImporterRuntime': changes => {
        applied.push(changes);
        for (const row of changes) values.set(row.key, row.value);
        return { applied: changes.length };
      },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog',
    { page: 'build-tools-maven-importing' });
  assert.ok(dialog());
  field('JDK for importer').value = 'custom'; field('JDK for importer').listeners.get('change')();
  field('Custom JDK path').value = 'C:\\JDK25'; field('Custom JDK path').listeners.get('input')();
  field('VM options for importer').value = '-Xmx768m'; field('VM options for importer').listeners.get('input')();
  button('Cancel').click();
  assert.equal(applied.length, 0);
  assert.equal(values.get(keys[0]), 'engine');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog',
    { page: 'build-tools-maven-importing' });
  field('JDK for importer').value = 'custom'; field('JDK for importer').listeners.get('change')();
  field('Custom JDK path').value = 'C:\\JDK25'; field('Custom JDK path').listeners.get('input')();
  field('VM options for importer').value = '-Xmx768m'; field('VM options for importer').listeners.get('input')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(applied.length, 0);
  assert.equal(validated.at(-1)[keys[0]], 'custom');
  valid = true;
  button('Apply').click(); await flush(); await flush();
  assert.equal(applied.length, 1);
  assert.deepEqual(Array.from(applied[0], row => row.key), keys);
  assert.equal(values.get(keys[0]), 'custom');
  assert.equal(values.get(keys[1]), 'C:\\JDK25');
  assert.equal(values.get(keys[2]), '-Xmx768m');
  button('Cancel').click();
});

test('Desktop Updates settings appear in the System Settings tree, stage changes, and route manual checks', async () => {
  const writes = [], checks = [];
  const defaults = new Map([
    ['rocketbrain.desktop.autoCheckUpdates', true],
    ['rocketbrain.desktop.updateChannel', 'installed'],
  ]);
  const current = new Map();
  const workbench = createWorkbench('intellij', false, 1, [], {
    configurationService: {
      keys: () => ({ default: [...defaults.keys()] }),
      inspect: key => ({ defaultValue: defaults.get(key), userValue: current.get(key) }),
      async updateValue(key, value, target) { writes.push([key, value, target]); current.set(key, value); },
    },
    externalCommands: { 'rocketbrain.desktop.checkForUpdates': () => checks.push('check') },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const action = label => find(element => element.tag === 'button' && element.textContent === label);
  const field = label => find(element => element.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'updates' });
  assert.equal(action('Updates'), undefined, 'updater settings stay hidden outside a Desktop installation');
  action('Cancel').click();
  workbench.updateContext('rocketbrain.desktopUpdaterAvailable', true);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'updates' });
  assert.ok(action('Updates'));
  assert.equal(field('Check IDE updates automatically').checked, true);
  assert.equal(field('Check IDE updates for').value, 'installed');
  field('Check IDE updates automatically').checked = false;
  field('Check IDE updates automatically').listeners.get('change')();
  field('Check IDE updates for').value = 'stable';
  field('Check IDE updates for').listeners.get('change')();
  action('Check for Updates').click(); await flush();
  assert.equal(checks.length, 0, 'unapplied channel choices are not silently ignored');
  action('Cancel').click();
  assert.deepEqual(writes, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'updates' });
  field('Check IDE updates for').value = 'stable';
  field('Check IDE updates for').listeners.get('change')();
  action('Apply').click(); await flush();
  assert.deepEqual(writes, [['rocketbrain.desktop.updateChannel', 'stable', 2]]);
  action('Check for Updates').click(); await flush();
  assert.deepEqual(checks, ['check']);
  action('OK').click(); await flush();
});

test('DataGrip System Settings exposes the project window policy in its expected tree location', async () => {
  const key = 'rocketbrain.datagrip.openProjectIn', writes = [];
  const configurationService = {
    keys: () => ({ default: [key] }),
    inspect: selected => ({ defaultValue: selected === key ? 'ask' : undefined,
      userValue: undefined, workspaceValue: undefined }),
    async updateValue(selected, value, target) { writes.push([selected, value, target]); },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog',
    { page: 'system-settings-datagrip' });
  const dialog = workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  assert.ok(dialog);
  const all = descendants(dialog);
  assert.ok(all.some(item => item.textContent === 'System Settings'));
  const policy = all.find(item => item.attributes.get('aria-label') === 'Open project in');
  assert.ok(policy);
  assert.equal(policy.value, 'ask');
  policy.value = 'newWindow'; policy.listeners.get('change')();
  all.find(item => item.tag === 'button' && item.textContent === 'Apply').click();
  await flush();
  assert.deepEqual(writes, [[key, 'newWindow', 2]]);
});

test('Java System Settings saves the project window policy from its expected tree location', async () => {
  const key = 'rocketbrain.java.openProjectIn', writes = [];
  const configurationService = {
    keys: () => ({ default: [key] }),
    inspect: selected => ({ defaultValue: selected === key ? 'ask' : undefined,
      userValue: undefined, workspaceValue: undefined }),
    async updateValue(selected, value, target) { writes.push([selected, value, target]); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog',
    { page: 'system-settings-java' });
  const dialog = workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  assert.ok(dialog);
  const all = descendants(dialog);
  assert.ok(all.some(item => item.textContent === 'System Settings'));
  const policy = all.find(item => item.attributes.get('aria-label') === 'Open project in');
  assert.ok(policy);
  assert.equal(policy.value, 'ask');
  policy.value = 'thisWindow'; policy.listeners.get('change')();
  all.find(item => item.tag === 'button' && item.textContent === 'Apply').click();
  await flush();
  assert.deepEqual(writes, [[key, 'thisWindow', 2]]);
});

test('Java System Settings project directory stages Browse, validates, saves, and reopens at application scope', async () => {
  const key = 'rocketbrain.java.newProject.defaultParent', stored = new Map(), writes = [], picks = [];
  const configurationService = {
    keys: () => ({ default: [key, 'rocketbrain.java.openProjectIn', 'window.restoreWindows'] }),
    inspect: selected => ({ defaultValue: selected === key ? '' : selected === 'window.restoreWindows' ? 'all' : 'ask',
      userValue: stored.get(selected), workspaceValue: undefined }),
    getValue: selected => stored.get(selected),
    async updateValue(selected, value, target) { writes.push([selected, value, target]); stored.set(selected, value); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService,
    fileDialogService: { async showOpenDialog(options) {
      picks.push(options); return [{ fsPath: 'C:\\SelectedProjects' }];
    } } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const all = () => descendants(dialog());
  const field = () => all().find(item => item.attributes.get('aria-label') === 'Default project directory');
  const button = label => all().find(item => item.tag === 'button' && item.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'system-settings-java' });
  assert.deepEqual(all().filter(item => item.className === 'rb-settings-section-heading').map(item => item.textContent),
    ['Project']);
  assert.equal(field().value, '');
  button('Browse…').click(); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(picks)), [{ title: 'Default project directory',
    canSelectFiles: false, canSelectFolders: true, canSelectMany: false }]);
  assert.equal(field().value, 'C:\\SelectedProjects');
  button('Cancel').click();
  assert.deepEqual(writes, [], 'Cancel must discard the selected folder');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'system-settings-java' });
  assert.equal(field().value, '');
  field().value = 'relative/projects'; field().listeners.get('input')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [], 'a relative path must not be stored');
  field().value = 'C:\\SavedProjects'; field().listeners.get('input')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [[key, 'C:\\SavedProjects', 2]], 'the directory persists at application scope');
  button('Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'system-settings-java' });
  assert.equal(field().value, 'C:\\SavedProjects', 'reopening reads the saved value');
  button('Cancel').click();
  const database = createWorkbench('datagrip', false, 1, [], { configurationService });
  await database.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'system-settings-datagrip' });
  assert.equal(descendants(database.root.querySelector('.rb-settings-backdrop')?.children[0])
    .some(item => item.attributes.get('aria-label') === 'Default project directory'), false,
  'the Java default must not silently change DataGrip project creation');
});

test('System Settings stages one app-wide startup restore setting across Java and DataGrip', async () => {
  const key = 'window.restoreWindows', user = new Map(), writes = [];
  const configurationService = {
    keys: () => ({ default: [key, 'rocketbrain.java.openProjectIn', 'rocketbrain.datagrip.openProjectIn'] }),
    inspect: selected => ({ defaultValue: selected === key ? 'all' : 'ask', userValue: user.get(selected) }),
    getValue: selected => user.get(selected) ?? (selected === key ? 'all' : 'ask'),
    async updateValue(selected, value, target) { writes.push([selected, value, target]); user.set(selected, value); },
  };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const field = (workbench) => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0])
    .find(item => item.attributes.get('aria-label') === 'Reopen projects on startup');
  const projectSection = (workbench) => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0])
    .filter(item => item.className === 'rb-settings-section-heading').map(item => item.textContent);
  const action = (workbench, label) => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0])
    .find(item => item.tag === 'button' && item.textContent === label);
  const java = createWorkbench('intellij', false, 1, [], { configurationService });
  await java.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'system-settings-java' });
  assert.deepEqual(projectSection(java), ['Project']);
  assert.equal(field(java).checked, true);
  assert.equal(field(java).disabled, false);
  field(java).checked = false; field(java).listeners.get('change')();
  action(java, 'Cancel').click();
  assert.deepEqual(writes.filter(([selected]) => selected === key), []);
  await java.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'system-settings-java' });
  assert.equal(field(java).checked, true);
  field(java).checked = false; field(java).listeners.get('change')();
  action(java, 'Apply').click(); await flush();
  assert.deepEqual(writes.filter(([selected]) => selected === key), [[key, 'none', 2]]);
  const database = createWorkbench('datagrip', false, 1, [], { configurationService });
  await database.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'system-settings-datagrip' });
  assert.deepEqual(projectSection(database), ['Project']);
  assert.equal(field(database).checked, false);
  field(database).checked = true; field(database).listeners.get('change')();
  action(database, 'Apply').click(); await flush();
  assert.deepEqual(writes.filter(([selected]) => selected === key), [[key, 'none', 2], [key, 'all', 2]]);
});

test('Appearance settings stage View changes, Apply persists them, and View keeps the page in sync', async () => {
  const profileStorage = new Map();
  const workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  const field = label => find(element => element.attributes.get('aria-label') === label);
  await flush();
  assert.equal(workbench.activityBarVisible, true);
  assert.ok(workbench.menus.some(row => row.item.command?.id === 'rocketbrain.desktop.appearanceSettings'));
  await workbench.commands.executeCommand('rocketbrain.desktop.appearanceSettings');
  assert.equal(field('Compact mode').checked, false);
  assert.equal(field('Show tool window bars').checked, true);
  field('Compact mode').checked = true; field('Compact mode').listeners.get('change')();
  field('Show tool window bars').checked = false; field('Show tool window bars').listeners.get('change')();
  button('Cancel').click();
  assert.equal(workbench.root.classList.contains('rb-compact-mode'), false);
  assert.equal(workbench.activityBarVisible, true);
  assert.equal(profileStorage.get('rocketbrain.workbench.compactMode'), undefined);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  field('Compact mode').checked = true; field('Compact mode').listeners.get('change')();
  field('Show tool window bars').checked = false; field('Show tool window bars').listeners.get('change')();
  button('Apply').click(); await flush();
  assert.ok(dialog(), 'Apply keeps Settings open');
  assert.equal(workbench.root.classList.contains('rb-compact-mode'), true);
  assert.equal(workbench.activityBarVisible, false);
  assert.equal(profileStorage.get('rocketbrain.workbench.compactMode'), 'true');
  assert.equal(profileStorage.get('rocketbrain.workbench.toolWindowBarsHidden.java'), 'true');
  button('Cancel').click();

  const restoredApplied = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']], { profileStorage });
  await flush();
  assert.equal(restoredApplied.root.classList.contains('rb-compact-mode'), true);
  assert.equal(restoredApplied.activityBarVisible, false);

  await workbench.commands.executeCommand('rocketbrain.desktop.toggleCompactMode');
  await workbench.commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  assert.equal(field('Compact mode').checked, false);
  assert.equal(field('Show tool window bars').checked, true);
  button('Cancel').click();
  const restored = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']], { profileStorage });
  await flush();
  assert.equal(restored.root.classList.contains('rb-compact-mode'), false);
  assert.equal(restored.activityBarVisible, true);
});

test('Project and Database option menu setting applies until Escape or focus changes', async () => {
  const profileStorage = new Map();
  const workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = () => descendants(dialog()).find(element => element.attributes.get('aria-label') ===
    'Keep popups open for toggle items');
  const settingsButton = label => descendants(dialog()).find(element => element.tag === 'button' &&
    element.textContent === label);
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const groupTabs = () => menu().children.find(row => row.children[0]?.textContent === 'Group Tabs').children[0];
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  assert.equal(field().checked, false);
  field().checked = true; field().listeners.get('change')();
  settingsButton('Cancel').click();
  assert.equal(profileStorage.has('rocketbrain.workbench.keepPopupsOpenForToggleItems.v1'), false);
  options.click(); groupTabs().click();
  assert.equal(menu(), undefined, 'Cancel keeps the previous close-on-toggle behavior');

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  field().checked = true; field().listeners.get('change')();
  settingsButton('Apply').click(); await flush();
  assert.ok(dialog(), 'Apply keeps Settings open');
  assert.equal(profileStorage.get('rocketbrain.workbench.keepPopupsOpenForToggleItems.v1'), 'true');
  settingsButton('OK').click();
  options.click();
  groupTabs().click();
  assert.ok(menu());
  assert.equal(groupTabs().attributes.get('aria-checked'), 'true');
  groupTabs().click();
  assert.equal(groupTabs().attributes.get('aria-checked'), 'false');
  workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(menu(), undefined);
  options.click();
  workbench.documentListeners.get('focusin')({ target: workbench.part('workbench.parts.editor') });
  assert.equal(menu(), undefined, 'focus leaving the popup closes it');

  const restored = createWorkbench('intellij', false, 1, [], { profileStorage });
  await flush();
  if (!restored.visible.has(0)) { restored.button('Project').click(); await flush(); }
  const restoredOptions = restored.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  restoredOptions.click();
  const restoredMenu = restored.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const restoredGroup = restoredMenu.children.find(row => row.children[0]?.textContent === 'Group Tabs').children[0];
  restoredGroup.click();
  assert.equal(restored.root.children.includes(restoredMenu), true,
    'the setting survives a new workbench window');

  const database = createWorkbench('datagrip', false, 1, [], {
    profileStorage, sidebarPaneTitles: ['Database Explorer'],
  });
  await flush();
  const dbOptions = database.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  dbOptions.click();
  const dbMenu = database.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const dbToolbar = dbMenu.children.find(child => child.textContent === 'Show Toolbar');
  dbToolbar.click();
  assert.equal(database.root.children.includes(dbMenu), true);
  assert.equal(dbToolbar.attributes.get('aria-checked'), 'false');
  database.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  const bar = database.header.children.find(group => group.className === 'rb-database-top-tools');
  bar.listeners.get('contextmenu')({ clientX: 300, clientY: 40,
    preventDefault() {}, stopPropagation() {} });
  const barMenu = database.root.children.find(child => child.className.includes('rb-database-bar-context-menu'));
  const names = barMenu.children[0];
  names.click();
  assert.equal(database.root.children.includes(barMenu), true);
  assert.equal(names.attributes.get('aria-checked'), 'true');
  database.documentListeners.get('focusin')({ target: database.part('workbench.parts.editor') });
  assert.equal(database.root.children.includes(barMenu), false);
});

test('Appearance moves the actual main menu among merged, separate, and hamburger positions', async () => {
  const profileStorage = new Map();
  let visibility = 'visible';
  let workbench;
  let compact;
  const configurationService = {
    keys: () => ({ default: [] }), inspect: () => ({}),
    getValue: key => key === 'window.menuBarVisibility' ? visibility : undefined,
    async updateValue(key, value, target) {
      assert.equal(key, 'window.menuBarVisibility'); assert.equal(target, 2);
      visibility = value;
      if (value === 'compact') {
        compact = workbench.part('workbench.parts.activitybar').ownerDocument.createElement('div');
        compact.className = 'menubar';
        workbench.part('workbench.parts.activitybar').prepend(compact);
      } else compact?.remove();
    },
  };
  workbench = createWorkbench('intellij', false, 1, [], { profileStorage, configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  const field = () => find(element => element.attributes.get('aria-label') === 'Main menu');
  const placementKey = 'rocketbrain.workbench.mainMenuPlacement.v1';
  const left = workbench.part('workbench.parts.titlebar').children[0].children[0];
  assert.equal(workbench.root.classList.contains('rb-main-menu-merge'), true);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  assert.deepEqual(field().children.map(option => option.textContent),
    ['Hide under Hamburger Button', 'Merge with Main Toolbar', 'Show above Main Toolbar']);
  assert.equal(field().value, 'merge');
  field().value = 'above'; field().listeners.get('change')();
  button('Cancel').click();
  assert.equal(profileStorage.has(placementKey), false);
  assert.equal(workbench.root.classList.contains('rb-main-menu-above'), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  assert.equal(field().value, 'merge', 'Cancel discards the selected placement');
  field().value = 'above'; field().listeners.get('change')();
  button('Apply').click(); await flush();
  assert.ok(dialog(), 'Apply leaves Settings open');
  assert.equal(workbench.root.classList.contains('rb-main-menu-above'), true);
  assert.equal(profileStorage.get(placementKey), 'above');
  assert.equal(visibility, 'visible');
  button('OK').click(); await flush();
  assert.equal(dialog(), undefined);
  const restarted = createWorkbench('intellij', false, 1, [], { profileStorage, configurationService });
  assert.equal(restarted.root.classList.contains('rb-main-menu-above'), true,
    'the separate menu row survives a new window');

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  field().value = 'hamburger'; field().listeners.get('change')();
  button('Apply').click(); await flush();
  assert.equal(visibility, 'compact');
  assert.equal(workbench.root.classList.contains('rb-main-menu-hamburger'), true);
  assert.equal(compact.parentElement, left, 'the compact Code OSS menu moves into the top left title bar');
  assert.equal(profileStorage.get(placementKey), 'hamburger');
  field().value = 'merge'; field().listeners.get('change')();
  button('OK').click(); await flush();
  assert.equal(visibility, 'visible');
  assert.equal(compact.parentElement, undefined, 'the old compact menu is removed by Code OSS');
  assert.equal(workbench.root.classList.contains('rb-main-menu-merge'), true);
  assert.equal(profileStorage.get(placementKey), 'merge');

  const placementSubmenu = workbench.menuRegistry.getMenuItems('appearance')
    .find(item => item.title === 'Main Menu' && item.submenu);
  assert.equal(placementSubmenu.submenu.id, 'RocketbrainMainMenuPlacementMenu');
  const placementActions = workbench.menuRegistry.getMenuItems(placementSubmenu.submenu)
    .filter(item => item.command?.id?.startsWith('rocketbrain.desktop.') && item.command.toggled);
  assert.deepEqual(placementActions.map(item => item.command.title),
    ['Hide under Hamburger Button', 'Merge with Main Toolbar', 'Show above Main Toolbar']);
  assert.deepEqual(placementActions.map(item => item.command.toggled.serialize()),
    ['rocketbrain.mainMenuPlacement == hamburger', 'rocketbrain.mainMenuPlacement == merge',
      'rocketbrain.mainMenuPlacement == above']);
  await workbench.commands.executeCommand('rocketbrain.desktop.showMainMenuAbove');
  assert.equal(workbench.root.classList.contains('rb-main-menu-above'), true);
  assert.equal(workbench.contextValue('rocketbrain.mainMenuPlacement'), 'above');
  assert.equal(profileStorage.get(placementKey), 'above');
  await workbench.commands.executeCommand('rocketbrain.desktop.showMainMenuAbove');
  assert.equal(workbench.root.classList.contains('rb-main-menu-above'), true,
    'choosing the selected menu placement again leaves it selected');
  await workbench.commands.executeCommand('rocketbrain.desktop.hideMainMenuUnderHamburger');
  assert.equal(workbench.root.classList.contains('rb-main-menu-hamburger'), true);
  assert.equal(workbench.contextValue('rocketbrain.mainMenuPlacement'), 'hamburger');
  assert.equal(visibility, 'compact');
  await workbench.commands.executeCommand('rocketbrain.desktop.mergeMainMenu');
  assert.equal(workbench.root.classList.contains('rb-main-menu-merge'), true);
  assert.equal(visibility, 'visible');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  assert.equal(field().value, 'merge', 'the View menu and Settings use the same state');
  button('Cancel').click();
});

test('Java Home starts with compact title and hamburger opens the native File menu', async () => {
  const home = createWorkbench('intellij', false, 0);
  const left = home.part('workbench.parts.titlebar').children[0].children[0];
  const controls = left.querySelector('.rb-home-title-controls');
  const menuButton = controls.children[1];
  const nativeMenu = home.root.ownerDocument.createElement('div');
  const fileButton = home.root.ownerDocument.createElement('button');
  nativeMenu.className = 'menubar';
  fileButton.className = 'menubar-menu-button';
  let opens = 0;
  home.root.ownerDocument.defaultView.MouseEvent = class {
    constructor(type, options) {this.type = type; Object.assign(this, options);}
  };
  fileButton.dispatchEvent = event => {if (event.type === 'mousedown') opens++; return true;};
  nativeMenu.append(fileButton);
  left.append(nativeMenu);

  assert.equal(home.root.classList.contains('rb-home-compact-menu'), true);
  assert.equal(controls.children[2].textContent, 'Rocketbrain Home');
  assert.equal(menuButton.attributes.get('aria-label'), 'Main Menu');
  const css = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  assert.match(css, /rb-home-title-controls\s*\{[^}]*-webkit-app-region:\s*no-drag/,
    'the native titlebar must deliver clicks to the Home hamburger');
  assert.match(css, /rb-home-menu-expanded[\s\S]*?\.menubar\s*\{\s*margin-inline-start:\s*34px;/,
    'the expanded File entry must cover the original Home hamburger pointer position');
  assert.match(css, /rb-home-menu-expanded[\s\S]*?\.menubar-menu-button:first-child\s*\{\s*min-width:\s*48px;/);
  menuButton.click(); await flush();
  assert.equal(home.root.classList.contains('rb-home-menu-expanded'), true);
  assert.equal(opens, 1, 'the hamburger opens the existing File menu');
  home.documentListeners.get('click')({target: home.root});
  assert.equal(home.root.classList.contains('rb-home-menu-expanded'), false,
    'clicking outside the File menu restores the compact Home header');
  menuButton.click();
  home.documentListeners.get('keyup')({key: 'Escape'});
  assert.equal(home.root.classList.contains('rb-home-menu-expanded'), false,
    'Escape restores the compact Home header');
  home.updateContext('workspaceFolderCount', 1);
  assert.equal(home.root.classList.contains('rb-home-compact-menu'), false,
    'the project window returns to its configured menu layout');
  assert.equal(home.root.classList.contains('rb-home-menu-expanded'), false);

  const custom = createWorkbench('intellij', false, 0, [], {
    profileStorage: new Map([['rocketbrain.workbench.mainMenuPlacement.v1', 'merge']]),
  });
  assert.equal(custom.root.classList.contains('rb-home-compact-menu'), false,
    'an explicit View menu choice takes precedence over the Home default');
});

test('Home Reload All refreshes clean text models and preserves dirty edits', async () => {
  const calls = [], warnings = [];
  const resource = name => ({scheme: 'file', path: `/project/${name}`, toString() {return `file:///project/${name}`;}});
  const clean = {resource: resource('Clean.java'), isResolved: () => true, isDirty: () => false};
  const dirty = {resource: resource('Dirty.java'), isResolved: () => true, isDirty: () => true};
  const remote = {resource: {scheme: 'untitled'}, isResolved: () => true, isDirty: () => false};
  const event = () => ({dispose() {}});
  const files = {models: [], onDidResolve: event, onDidChangeDirty: event,
    onDidSave: event, onDidRevert: event, onDidRemove: event, onDidSaveError: event,
    async resolve(uri, options) {calls.push(['resolve', uri.path, options]);}};
  const workbench = createWorkbench('intellij', false, 0, [], {
    expireCommandAccessorAfterDispatch: true,
    textFileService: {files},
    notificationService: {error: assert.fail, info() {}, warn: text => warnings.push(text)},
    refreshExplorer: () => calls.push(['refresh']),
  });
  files.models.push(clean, dirty, remote);
  const result = await workbench.commands.executeCommand('rocketbrain.desktop.homeReloadAllFromDisk');
  assert.equal(result.reloaded, 1);
  assert.equal(result.skippedDirty, 1);
  assert.equal(result.failed, 0);
  assert.deepEqual(calls.map(call => call[0]), ['resolve', 'refresh']);
  assert.equal(calls[0][1], '/project/Clean.java');
  assert.equal(calls[0][2].reload.async, false);
  assert.equal(calls[0][2].forceReadFromFile, true);
  assert.deepEqual(warnings, []);

  files.models = [];
  calls.length = 0;
  const empty = await workbench.commands.executeCommand('rocketbrain.desktop.homeReloadAllFromDisk');
  assert.equal(empty.reloaded, 0);
  assert.deepEqual(calls, [['refresh']], 'the empty Home refreshes without a modal or a file revert');
});

test('Java Home File menu follows its observed routes without leaking workspace or DataGrip entries', async () => {
  const home = createWorkbench('intellij', false, 0);
  const visible = (workbench, id) => workbench.menuRegistry.getMenuItems(id)
    .filter(item => !item.when || item.when.evaluate({ getValue: key => workbench.contextValue(key) }));
  const labels = rows => Array.from(rows, item => item.submenu ? item.title : item.command?.title).filter(Boolean);
  assert.equal(home.contextValue('rocketbrain.homeFileMenu'), true);
  assert.deepEqual(labels(visible(home, 'file')), [
    'New', 'Open…', 'Recent Projects', 'Connect to Remote…', 'Settings…',
    'Project Structure…', 'Plugins…', 'File Properties', 'Local History',
    'Save All', 'Reload All from Disk', 'Repair IDE…', 'Invalidate Caches…',
    'Manage IDE Settings', 'New Projects Setup', 'Save File as Template…',
    'Export', 'Print…', 'Power Save Mode', 'Exit'
  ]);
  const history = visible(home, 'file').find(item => item.title === 'Local History');
  assert.equal(history.submenu.id, 'RocketbrainHomeLocalHistoryMenu');
  const historyChildren = visible(home, history.submenu);
  assert.deepEqual(historyChildren.map(item => item.command?.title),
    ['History…', 'Show History for Project…', 'Recent Changes', 'Put Label…'],
    'Home Local History retains the four observed routes in their original order');
  assert.deepEqual(historyChildren.map(item => item.group),
    ['01_file', '02_project', '02_project', '02_project'],
    'the disabled file history row is separated from the project actions');
  assert.equal(historyChildren[2].command?.id, 'rocketbrain.desktop.homeLocalHistoryRecentChanges',
    'Home recent changes requires its observed left-pane history tool window');
  for (const row of historyChildren) {
    assert.equal(row.command?.precondition?.evaluate({ getValue: () => undefined }), false,
      `${row.command?.title} stays disabled until the original dialog and action are implemented`);
  }
  const exportMenu = visible(home, 'file').find(item => item.title === 'Export');
  assert.equal(exportMenu.submenu.id, 'RocketbrainHomeExportMenu',
    'the observed Export arrow remains visible');
  const exportChildren = visible(home, exportMenu.submenu);
  assert.deepEqual(exportChildren.map(item => item.command?.title),
    ['Files or Selection to HTML…', 'Project to Eclipse…'],
    'the Home submenu contains the two observed export routes in order');
  assert.deepEqual(exportChildren.map(item => item.command?.id),
    ['rocketbrain.desktop.exportFilesToHtml', 'rocketbrain.desktop.exportProjectToEclipse']);
  const reload = visible(home, 'file').find(item => item.command?.title === 'Reload All from Disk');
  assert.equal(reload.command.precondition, undefined,
    'Reload All from Disk is enabled for the observed empty Home');
  const unavailable = ['Save File as Template…',
    'Print…', 'Power Save Mode'];
  for (const title of unavailable) {
    const row = visible(home, 'file').find(item => item.command?.title === title);
    assert.ok(row && !row.command.precondition.evaluate({ getValue: () => undefined }),
      `${title} is visible but disabled until its observed behavior is implemented`);
  }
  const fileGroups = visible(home, 'file').map(item => item.group);
  assert.equal(fileGroups.findIndex(group => group === '04_history'), 8,
    'Home Local History sits after File Properties as its own group');
  assert.ok(fileGroups.indexOf('07_export') > fileGroups.indexOf('06_setup'));
  assert.equal(visible(home, { id: 'RocketbrainFileNewMenu' })
    .some(item => item.command?.id === 'rocketbrain.desktop.newDataSourceDialog'), false);
  assert.equal(visible(home, { id: 'RocketbrainFileNewMenu' })
    .some(item => item.command?.id === 'workbench.action.files.newUntitledFile'), false);
  const homeNavigate = visible(home, 'main').filter(item => item.submenu === 'go');
  assert.equal(homeNavigate.length, 1, 'the empty Home keeps one Navigate root');
  assert.deepEqual(JSON.parse(JSON.stringify(homeNavigate[0].title)),
    { value: 'Navigate', original: 'Go', mnemonicTitle: '&&Navigate' },
    'Code OSS requires a structured root title to render it in the actual menubar');
  assert.equal(visible(home, 'main').some(item => item.submenu?.id === 'RocketbrainVcsMenu'), false,
    'the Home header omits the project VCS root');

  await home.commands.executeCommand('rocketbrain.desktop.pluginsDialog');
  assert.ok(home.events.some(event => event[0] === 'command' && event[1] === 'rocketbrain.desktop.settingsDialog' &&
    event[2]?.page === 'plugins'), 'Home File > Plugins opens the existing Plugins settings page');
  home.updateContext('workspaceFolderCount', 1);
  assert.equal(home.contextValue('rocketbrain.homeFileMenu'), false);
  assert.ok(visible(home, 'file').some(item => item.command?.id === 'rocketbrain.java.importProject'),
    'the project menu retains Java import');
  assert.equal(visible(home, 'file').some(item => item.command?.id === 'rocketbrain.desktop.pluginsDialog'), false);

  const database = createWorkbench('datagrip', false, 0);
  assert.equal(database.contextValue('rocketbrain.homeFileMenu'), false);
  assert.ok(visible(database, 'file').some(item => item.command?.id === 'rocketbrain.desktop.dataSourcesDialog'));
  assert.ok(visible(database, { id: 'RocketbrainFileNewMenu' })
    .some(item => item.command?.id === 'rocketbrain.desktop.newDataSourceDialog'));
});

test('Java Home View follows the observed menu hierarchy while preserving project and Database View', () => {
  const home = createWorkbench('intellij', false, 0);
  const project = createWorkbench('intellij', false, 1);
  const database = createWorkbench('datagrip', false, 0);
  const visible = (workbench, id) => workbench.menuRegistry.getMenuItems(id)
    .filter(item => !item.when || item.when.evaluate({ getValue: key => workbench.contextValue(key) }));
  const labels = rows => Array.from(rows, item => item.submenu ? item.title : item.command?.title);
  const homeView = visible(home, 'view');
  assert.deepEqual(labels(homeView), [
    'Tool Windows', 'Appearance', 'Quick Definition', 'Show Sibling Methods',
    'Quick Type Definition', 'Show Bytecode', 'Recent Locations', 'Recent Files',
    'Recently Changed Files', 'Recent Changes', 'Quick Switch Scheme',
    'Reset Font Size in All Editors', 'Bidi Text Base Direction',
  ]);
  assert.equal(homeView[10].command.id, 'rocketbrain.desktop.quickSwitchScheme',
    'the original Home Quick Switch Scheme is a direct command, not a submenu');
  assert.equal(homeView.find(item => item.title === 'Appearance').submenu.id,
    'RocketbrainHomeAppearanceMenu');
  const disabled = ['Quick Definition', 'Show Sibling Methods', 'Quick Type Definition',
    'Show Bytecode', 'Recent Locations', 'Recently Changed Files', 'Recent Changes',
    'Reset Font Size in All Editors'];
  for (const title of disabled) {
    const item = homeView.find(row => row.command?.title === title);
    assert.equal(item.command.precondition.evaluate({ getValue: () => undefined }), false,
      `${title} has no empty-Home implementation`);
  }
  const appearance = visible(home, homeView[1].submenu);
  assert.deepEqual(labels(appearance), [
    'Enter Distraction Free Mode', 'Enter Zen Mode', 'Enter Full Screen',
    'Enter Presentation Mode', 'Compact Mode', 'IDE Zoom…',
    'Presentation Assistant', 'Main Menu', 'Toolbar', 'Navigation Bar',
    'Tool Window Bars', 'Status Bar', 'Status Bar Widgets',
  ]);
  assert.equal(appearance.find(item => item.title === 'Navigation Bar').submenu.id,
    'RocketbrainNavigationBarPlacementMenu');
  const mainMenu = visible(home, appearance.find(item => item.title === 'Main Menu').submenu);
  assert.deepEqual(labels(mainMenu), [
    'Hide Hamburger Button When Menu Bar Is Visible', 'Merge with Main Toolbar',
    'Show above Main Toolbar',
  ]);
  assert.equal(mainMenu[0].command.precondition.evaluate({ getValue: () => undefined }), false,
    'the original conditional hamburger toggle stays disabled until its behavior is implemented');
  assert.equal(mainMenu[0].command.icon.id, 'check');
  assert.equal(mainMenu[1].command.id, 'rocketbrain.desktop.mergeMainMenu');
  assert.equal(mainMenu[2].command.id, 'rocketbrain.desktop.showMainMenuAbove');
  const bidi = visible(home, homeView.at(-1).submenu);
  assert.deepEqual(labels(bidi), ['Content Based', 'Left to Right', 'Right to Left']);
  for (const item of bidi) assert.equal(item.command.precondition.evaluate({ getValue: () => undefined }), false);
  assert.equal(bidi[0].command.icon.id, 'check');
  for (const workbench of [project, database]) {
    const view = visible(workbench, 'view');
    assert.ok(view.some(item => item.title === 'Appearance' && item.submenu === 'appearance'),
      'project and Database keep the native Appearance submenu');
    assert.equal(view.some(item => item.title === 'Bidi Text Base Direction'), false,
      'Home-only rows do not leak into other modes');
  }
});

test('Home File entries use their own Main Menu customization without changing the project File menu', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 0, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const visibleIds = () => workbench.menuRegistry.getMenuItems('file')
    .filter(item => !item.when || item.when.evaluate({ getValue: key => workbench.contextValue(key) }))
    .map(item => item.command?.id);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Main Menu').click();
  assert.ok(button('Home › File'), 'the observed Home list is editable in the View menu settings');
  button('Home › File').click();
  button('Plugins…').click(); button('Remove').click();
  assert.ok(visibleIds().includes('rocketbrain.desktop.pluginsDialog'), 'Cancel/Apply owns the draft');
  button('Apply').click(); await flush();
  assert.equal(visibleIds().includes('rocketbrain.desktop.pluginsDialog'), false);
  const saved = JSON.parse(profileStorage.get('rocketbrain.workbench.mainMenu.v1'));
  assert.ok(saved.RocketbrainHomeFileMenu.hidden.includes('home:command:rocketbrain.desktop.pluginsDialog'));
  workbench.updateContext('workspaceFolderCount', 1);
  assert.ok(visibleIds().includes('rocketbrain.java.importProject'),
    'a Home customization does not alter the project File menu');

  workbench = createWorkbench('intellij', false, 0, [], { profileStorage });
  assert.equal(visibleIds().includes('rocketbrain.desktop.pluginsDialog'), false,
    'the Home-specific customization persists in a new window');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Main Menu').click(); button('Home › File').click();
  button('Exit').click(); button('Move Up').click(); button('Apply').click(); await flush();
  const labels = workbench.menuRegistry.getMenuItems('file')
    .filter(item => !item.when || item.when.evaluate({ getValue: key => workbench.contextValue(key) }))
    .map(item => item.submenu ? item.title : item.command?.title);
  assert.ok(labels.indexOf('Exit') < labels.indexOf('Power Save Mode') &&
    labels.indexOf('Exit') > labels.indexOf('New Projects Setup'),
    'the saved Home File order changes the menu that opens from the hamburger');
});

test('Home File Recent Projects opens a bounded submenu and keeps recent repair cancellation intact', async () => {
  const uri = name => ({ scheme: 'file', fsPath: `C:\\Projects\\${name}`, path: `/C:/Projects/${name}`,
    toString: () => `file:///C:/Projects/${name}` });
  const entries = Array.from({ length: 18 }, (_, index) => ({ folderUri: uri(`Project${index}`),
    label: `Project${index}` }));
  const history = [], openCalls = [];
  let recentChange;
  const workspacesService = {
    onDidChangeRecentlyOpened: callback => { recentChange = callback; return { dispose() {} }; },
    getRecentlyOpened: async () => ({ workspaces: entries, files: [] }),
    async addRecentlyOpened(items) { history.push(['add', items]); },
    async removeRecentlyOpened(items) { history.push(['remove', items]); },
  };
  const workbench = createWorkbench('intellij', false, 0, [], { workspacesService,
    externalCommands: { 'rocketbrain.java.openProject': argument => {
      openCalls.push(argument);
      return argument.origin === 'recent' ? { status: 'missing' } : { status: 'cancelled' };
    } } });
  await flush(); await flush();
  const visibleFile = () => workbench.menuRegistry.getMenuItems('file')
    .filter(item => !item.when || item.when.evaluate({ getValue: key => workbench.contextValue(key) }));
  const recent = visibleFile().find(item => item.title === 'Recent Projects');
  assert.equal(recent.submenu.id, 'RocketbrainHomeRecentMenu', 'the Home route has a submenu arrow');
  const rows = () => workbench.menuRegistry.getMenuItems(recent.submenu);
  const projectRows = rows().filter(item => item.group === '01_recent');
  assert.equal(projectRows.length, 16, 'the submenu has a bounded first page');
  assert.equal(projectRows[0].command.title, 'Project0');
  assert.equal(projectRows.at(-1).command.title, 'Project15');
  const browse = rows().find(item => item.command?.title === 'Browse All Recent Projects…');
  assert.equal(browse.command.id, 'rocketbrain.desktop.browseAllRecentProjects',
    'the Home submenu avoids Code OSS recent-path injection');
  await workbench.commands.executeCommand(browse.command.id);
  assert.ok(workbench.events.some(event => event[0] === 'command' &&
    event[1] === 'workbench.action.openRecent'), 'the existing picker reaches later projects');
  assert.ok(projectRows.every(item => !item.command.id.includes('Projects') &&
    !item.command.id.includes('Project0')), 'registered action IDs contain no project path or title');

  await workbench.commands.executeCommand(projectRows[0].command.id);
  assert.equal(openCalls.length, 2, 'the existing missing-project review is reused');
  assert.equal(openCalls[0].uri.fsPath, entries[0].folderUri.fsPath);
  assert.equal(openCalls[1].repairMissingRecent, true);
  assert.deepEqual(history, [], 'cancelling repair does not rewrite the recent list');

  entries.splice(0, entries.length, { folderUri: uri('Replacement'), label: 'Replacement' });
  recentChange(); await flush(); await flush();
  assert.deepEqual(rows().filter(item => item.group === '01_recent').map(item => item.command.title),
    ['Replacement']);
  assert.equal(rows().some(item => item.command?.title === 'Project0'), false);
  workbench.updateContext('workspaceFolderCount', 1);
  assert.equal(visibleFile().some(item => item.submenu?.id === 'RocketbrainHomeRecentMenu'), false,
    'project File uses its original menu instead of the Home recent list');
  const database = createWorkbench('datagrip', false, 0);
  assert.equal(database.menuRegistry.getMenuItems('file').some(item =>
    item.submenu?.id === 'RocketbrainHomeRecentMenu' &&
    (!item.when || item.when.evaluate({ getValue: key => database.contextValue(key) }))), false);
});

test('Editor Appearance and Editor Tabs keep the original hierarchy and persist supported controls', async () => {
  const defaults = new Map([
    ['editor.fontSize', 14], ['editor.tabSize', 4],
    ['editor.lineNumbers', 'on'], ['editor.guides.indentation', true], ['editor.selectionHighlight', true],
    ['workbench.editor.wrapTabs', false], ['workbench.editor.tabSizing', 'fit'],
    ['workbench.editor.pinnedTabsOnSeparateRow', false], ['workbench.editor.showIcons', true],
    ['workbench.editor.enablePreview', true],
  ]);
  const user = new Map(), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); user.set(key, value); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  const field = label => find(element => element.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-appearance' });
  assert.ok(find(element => element.attributes.get('aria-label') === 'Editor > General > Appearance'));
  assert.equal(button('Editor Tabs').attributes.get('aria-label'), 'Editor > General > Editor Tabs');
  assert.equal(button('Code Style').attributes.get('aria-label'), 'Editor > Code Style');
  assert.equal(field('Show line numbers').value, 'on');
  field('Show line numbers').value = 'relative'; field('Show line numbers').listeners.get('change')();
  field('Show indent guides').checked = false; field('Show indent guides').listeners.get('change')();
  button('Cancel').click();
  assert.deepEqual(writes, []);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-appearance' });
  field('Show line numbers').value = 'relative'; field('Show line numbers').listeners.get('change')();
  field('Highlight occurrences of selected text').checked = false;
  field('Highlight occurrences of selected text').listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes.slice(0, 2), [
    ['editor.lineNumbers', 'relative', 2], ['editor.selectionHighlight', false, 2],
  ]);
  button('Editor Tabs').click();
  assert.equal(field('Show tabs in').value, 'false');
  field('Show tabs in').value = 'true'; field('Show tabs in').listeners.get('change')();
  field('When one row does not fit').value = 'shrink'; field('When one row does not fit').listeners.get('change')();
  field('Show pinned tabs in a separate row').checked = true;
  field('Show pinned tabs in a separate row').listeners.get('change')();
  field('Enable preview tab').checked = false; field('Enable preview tab').listeners.get('change')();
  button('OK').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.deepEqual(writes.slice(2), [
    ['workbench.editor.wrapTabs', true, 2], ['workbench.editor.tabSizing', 'shrink', 2],
    ['workbench.editor.pinnedTabsOnSeparateRow', true, 2], ['workbench.editor.enablePreview', false, 2],
  ]);

  const restored = createWorkbench('intellij', false, 1, [], { configurationService });
  await restored.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  const restoredDialog = restored.root.querySelector('.rb-settings-backdrop')?.children[0];
  const restoredFields = descendants(restoredDialog);
  assert.equal(restoredFields.find(element => element.attributes.get('aria-label') === 'Show tabs in').value, 'true');
  assert.equal(restoredFields.find(element => element.attributes.get('aria-label') === 'Enable preview tab').checked, false);
});

test('Window and tab context menus reopen Editor Tabs after the tab strip is hidden', async () => {
  const placementKey = 'rocketbrain.workbench.editorTabPlacement';
  const defaults = new Map([['workbench.editor.showTabs', 'multiple'], [placementKey, 'top']]);
  const user = new Map(), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); user.set(key, value); },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const menu = id => workbench.menus.find(row => (row.id?.id ?? row.id) === id &&
    row.item.command?.id === 'rocketbrain.desktop.configureEditorTabs');
  assert.ok(workbench.menus.some(row => row.id?.id === 'RocketbrainWindowMenu' &&
    row.item.submenu?.id === 'RocketbrainEditorTabsMenu' && row.item.title === 'Editor Tabs'));
  assert.ok(menu('RocketbrainEditorTabsMenu'));
  assert.ok(menu('editor-title-context'));
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = host => host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const control = host => descendants(dialog(host)).find(element => element.attributes.get('aria-label') === 'Tab placement');
  const button = (host, label) => descendants(dialog(host)).find(element => element.tag === 'button' && element.textContent === label);

  await workbench.commands.executeCommand(menu('RocketbrainEditorTabsMenu').item.command.id);
  assert.equal(control(workbench).value, 'top');
  control(workbench).value = 'none'; control(workbench).listeners.get('change')();
  button(workbench, 'Cancel').click();
  assert.deepEqual(writes, []);

  await workbench.commands.executeCommand(menu('editor-title-context').item.command.id);
  control(workbench).value = 'none'; control(workbench).listeners.get('change')();
  button(workbench, 'OK').click(); await flush();
  assert.deepEqual(writes, [['workbench.editor.showTabs', 'none', 2], [placementKey, 'none', 2]]);
  assert.equal(dialog(workbench), undefined);

  const restored = createWorkbench('datagrip', false, 1, [], { configurationService });
  await restored.commands.executeCommand('rocketbrain.desktop.configureEditorTabs');
  assert.equal(control(restored).value, 'none');
  control(restored).value = 'bottom'; control(restored).listeners.get('change')();
  button(restored, 'OK').click(); await flush();
  assert.deepEqual(writes.slice(2), [[placementKey, 'bottom', 2], ['workbench.editor.showTabs', 'multiple', 2]]);
  const bottom = createWorkbench('datagrip', false, 1, [], { configurationService });
  await bottom.commands.executeCommand('rocketbrain.desktop.configureEditorTabs');
  assert.equal(control(bottom).value, 'bottom');
});

test('IntelliJ Window menu cycles only open project windows in both directions', async () => {
  const focused = [], queries = [];
  const nativeHostService = { windowId: 5,
    async getWindows(options) {
      queries.push(options);
      return [
        { id: 2, title: 'Billing', workspace: { id: 'billing' } },
        { id: 4, title: 'DataGrip', workspace: { id: 'database' } },
        { id: 5, title: 'Orders', workspace: { id: 'orders' } },
        { id: 9, title: 'Inventory', workspace: { id: 'inventory' } },
        { id: 10, title: 'Welcome' },
      ];
    },
    async focusWindow(options) { focused.push(options.targetWindowId); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { nativeHostService,
    BroadcastChannel: projectModeChannel(new Map([[2, 'java'], [4, 'database'], [9, 'java']])) });
  const menu = workbench.menus.filter(row => row.id?.id === 'RocketbrainWindowMenu' &&
    row.item.group === '4_project_windows').map(row => row.item.command.title);
  assert.deepEqual(menu, ['Next Project Window', 'Previous Project Window']);
  const bindings = require('../package.json').contributes.keybindings;
  assert.deepEqual(bindings.filter(row => ['rocketbrain.desktop.nextProjectWindow',
    'rocketbrain.desktop.previousProjectWindow'].includes(row.command)).map(row => [row.key, row.when]), [
    ['ctrl+alt+]', 'rocketbrain.workspaceMode == intellij && !inQuickOpen'],
    ['ctrl+alt+[', 'rocketbrain.workspaceMode == intellij && !inQuickOpen'],
  ]);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.nextProjectWindow'), true);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.previousProjectWindow'), true);
  nativeHostService.windowId = 9;
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.nextProjectWindow'), true);
  assert.deepEqual(focused, [9, 2, 2]);
  assert.ok(queries.every(options => options.includeAuxiliaryWindows === false));
});

test('IntelliJ Window chooser focuses a selected project and leaves cancel or the current window alone', async () => {
  const focused = [];
  const nativeHostService = { windowId: 3,
    async getWindows() { return [
      { id: 3, title: 'Orders', workspace: { id: 'orders' } },
      { id: 7, title: 'Welcome' },
      { id: 8, title: 'Billing', filename: 'C:\\Projects\\Billing', workspace: { id: 'billing' } },
    ]; },
    async focusWindow(options) { focused.push(options.targetWindowId); },
  };
  const settings = { nativeHostService, pick: 'Billing',
    BroadcastChannel: projectModeChannel(new Map([[8, 'java']])) };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.switchProjectWindow'), true);
  assert.deepEqual(focused, [8]);
  assert.deepEqual(workbench.events.find(event => event[0] === 'pick'),
    ['pick', 'Switch to project window', ['Orders', 'Billing']]);
  settings.pick = 'Orders';
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.switchProjectWindow'), false);
  settings.pick = 'Cancel';
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.switchProjectWindow'), false);
  assert.deepEqual(focused, [8]);
  const database = createWorkbench('datagrip', false, 1, [], { nativeHostService });
  assert.equal(await database.commands.executeCommand('rocketbrain.desktop.nextProjectWindow'), false);
  assert.deepEqual(focused, [8]);
});

test('IntelliJ Window switching excludes unknown and stale project modes', async () => {
  const focused = [];
  const nativeHostService = { windowId: 1,
    async getWindows() { return [
      { id: 1, title: 'Current', workspace: { id: 'current' } },
      { id: 2, title: 'Database', workspace: { id: 'database' } },
      { id: 3, title: 'Unknown', workspace: { id: 'unknown' } },
      { id: 4, title: 'Stale', workspace: { id: 'stale' } },
    ]; },
    async focusWindow(options) { focused.push(options.targetWindowId); },
  };
  const BaseChannel = projectModeChannel(new Map([[2, 'database']]));
  class StaleChannel extends BaseChannel {
    postMessage(message) {
      super.postMessage(message);
      if (message.kind === 'request' && message.targetWindowId === 4) {
        queueMicrotask(() => this.onmessage?.({ data: { kind: 'response',
          nonce: 'previous-request', windowId: 4, mode: 'java' } }));
      }
    }
  }
  const settings = { nativeHostService, BroadcastChannel: StaleChannel, pick: 'Unknown' };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.nextProjectWindow'), false);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.switchProjectWindow'), false);
  assert.deepEqual(workbench.events.find(event => event[0] === 'pick'),
    ['pick', 'Switch to project window', ['Current']]);
  assert.deepEqual(focused, []);
});

test('IntelliJ Window chooser rechecks project mode before focusing a selected window', async () => {
  const focused = [], modes = new Map([[8, 'java']]);
  let requests = 0;
  const nativeHostService = { windowId: 3,
    async getWindows() { return [
      { id: 3, title: 'Current', workspace: { id: 'current' } },
      { id: 8, title: 'Billing', workspace: { id: 'billing' } },
    ]; },
    async focusWindow(options) { focused.push(options.targetWindowId); },
  };
  const BroadcastChannel = projectModeChannel(modes, id => {
    if (id === 8 && ++requests === 2) modes.set(8, 'database');
  });
  const workbench = createWorkbench('intellij', false, 1, [],
    { nativeHostService, BroadcastChannel, pick: 'Billing' });
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.switchProjectWindow'), false);
  assert.equal(requests, 2);
  assert.deepEqual(focused, []);
});

test('IntelliJ Window menu shows live Java projects directly and rechecks each selected entry', async () => {
  const focused = [], modes = new Map([[2, 'java'], [4, 'database']]);
  const nativeHostService = { windowId: 5,
    async getWindows() { return [
      { id: 2, title: 'Billing', workspace: { id: 'billing' } },
      { id: 4, title: 'DataGrip', workspace: { id: 'database' } },
      { id: 5, title: 'Orders', workspace: { id: 'orders' } },
      { id: 9, title: 'No response', workspace: { id: 'unknown' } },
    ]; },
    async focusWindow({ targetWindowId }) { focused.push(targetWindowId); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { nativeHostService,
    BroadcastChannel: projectModeChannel(modes) });
  await new Promise(resolve => setTimeout(resolve, 330));
  const entries = () => workbench.menus.filter(row => row.id?.id === 'RocketbrainWindowMenu' &&
    row.item.group === '5_open_projects').map(row => row.item.command);
  assert.deepEqual(entries().map(row => row.title), ['Billing', 'Orders']);
  assert.deepEqual(entries().map(row => row.toggled?.value), [2, 5]);
  assert.equal(workbench.contextValue('rocketbrain.currentWindowId'), 5);
  assert.equal(await workbench.commands.executeCommand(entries()[1].id), false);
  assert.equal(await workbench.commands.executeCommand(entries()[0].id), true);
  assert.deepEqual(focused, [2]);
  modes.set(2, 'database');
  assert.equal(await workbench.commands.executeCommand(entries()[0].id), false);
  assert.deepEqual(focused, [2]);
});

test('IntelliJ Window menu omits a project that closes while its mode is queried', async () => {
  let windows = [
    { id: 1, title: 'Current', workspace: { id: 'current' } },
    { id: 8, title: 'Closing', workspace: { id: 'closing' } },
  ];
  const BroadcastChannel = projectModeChannel(new Map([[8, 'java']]), id => {
    if (id === 8) windows = windows.filter(window => window.id !== 8);
  });
  const workbench = createWorkbench('intellij', false, 1, [], {
    nativeHostService: { windowId: 1, async getWindows() { return windows; } }, BroadcastChannel,
  });
  await flush();
  assert.deepEqual(workbench.menus.filter(row => row.id?.id === 'RocketbrainWindowMenu' &&
    row.item.group === '5_open_projects').map(row => row.item.command.title), ['Current']);
});

test('IntelliJ Window project entries refresh on open, focus, mode change, and menu opening', async () => {
  const modes = new Map([[2, 'java']]), listeners = {};
  let windows = [
    { id: 1, title: 'Current', workspace: { id: 'current' } },
    { id: 2, title: 'Billing', workspace: { id: 'billing' } },
  ];
  let channel;
  const BaseChannel = projectModeChannel(modes);
  class SignalChannel extends BaseChannel {
    constructor(name) { super(name); channel = this; }
    close() { this.closed = true; }
  }
  const nativeHostService = { windowId: 1, async getWindows() { return windows; },
    onDidOpenMainWindow(listener) { listeners.open = listener; return { dispose() { delete listeners.open; } }; },
    onDidFocusMainWindow(listener) { listeners.focus = listener; return { dispose() { delete listeners.focus; } }; },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { nativeHostService,
    BroadcastChannel: SignalChannel });
  const entries = () => workbench.menus.filter(row => row.id?.id === 'RocketbrainWindowMenu' &&
    row.item.group === '5_open_projects').map(row => row.item.command.title);
  await flush();
  assert.deepEqual(entries(), ['Current', 'Billing']);
  modes.set(2, 'database');
  channel.onmessage({ data: { kind: 'changed', windowId: 2 } });
  await flush();
  assert.deepEqual(entries(), ['Current']);
  modes.set(2, 'java');
  listeners.focus();
  await flush();
  assert.deepEqual(entries(), ['Current', 'Billing']);
  windows = windows.filter(window => window.id !== 2);
  listeners.focus();
  await flush();
  assert.deepEqual(entries(), ['Current']);
  windows.push({ id: 7, title: 'Inventory', workspace: { id: 'inventory' } });
  modes.set(7, 'java');
  listeners.open();
  await flush();
  assert.deepEqual(entries(), ['Current', 'Inventory']);
  windows.push({ id: 8, title: 'Reports', workspace: { id: 'reports' } });
  modes.set(8, 'java');
  await new Promise(resolve => setTimeout(resolve, 260));
  workbench.openMenu('RocketbrainWindowMenu');
  assert.deepEqual(entries(), ['Current', 'Inventory']);
  await flush();
  assert.deepEqual(entries(), ['Current', 'Inventory', 'Reports']);
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  assert.deepEqual(entries(), []);
  await flush();
  workbench.updateContext('rocketbrain.workspaceMode', 'intellij');
  await flush();
  assert.deepEqual(entries(), ['Current', 'Inventory', 'Reports']);
  workbench.dispose();
  assert.deepEqual(entries(), []);
  assert.equal(channel.closed, true);
  assert.equal(listeners.open, undefined);
  assert.equal(listeners.focus, undefined);
});

test('IntelliJ Window direct entries clear immediately when mode changes during refresh', async () => {
  let windows = [
    { id: 1, title: 'Current', workspace: { id: 'current' } },
    { id: 2, title: 'Billing', workspace: { id: 'billing' } },
  ];
  let onOpen;
  const nativeHostService = { windowId: 1, async getWindows() { return windows; },
    onDidOpenMainWindow(listener) { onOpen = listener; return { dispose() {} }; },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { nativeHostService,
    BroadcastChannel: projectModeChannel(new Map([[2, 'java']])) });
  const entries = () => workbench.menus.filter(row => row.id?.id === 'RocketbrainWindowMenu' &&
    row.item.group === '5_open_projects').map(row => row.item.command.title);
  await flush();
  assert.deepEqual(entries(), ['Current', 'Billing']);
  windows = [...windows, { id: 9, title: 'Unknown', workspace: { id: 'unknown' } }];
  onOpen();
  assert.deepEqual(entries(), ['Current', 'Billing']);
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  assert.deepEqual(entries(), []);
  await new Promise(resolve => setTimeout(resolve, 330));
  assert.deepEqual(entries(), []);
});

function projectModeChannel(modes, onRequest = () => {}) {
  return class ProjectModeChannel {
    constructor(name) { assert.equal(name, 'rocketbrain.project-window-mode.v1'); }
    postMessage(message) {
      if (message.kind !== 'request') return;
      onRequest(message.targetWindowId);
      const mode = modes.get(message.targetWindowId);
      if (mode) queueMicrotask(() => this.onmessage?.({ data: {
        kind: 'response', nonce: message.nonce, windowId: message.targetWindowId, mode,
      } }));
    }
    close() {}
  };
}

test('IntelliJ File menu closes the current, other, and all project windows through their distinct routes', async () => {
  const operations = [];
  let windows = [
    { id: 2, title: 'Billing', workspace: { id: 'billing' } },
    { id: 4, title: 'Welcome' },
    { id: 5, title: 'Orders', workspace: { id: 'orders' } },
    { id: 9, title: 'Inventory', workspace: { id: 'inventory' } },
  ];
  const nativeHostService = { windowId: 5,
    async getWindows(options) {
      assert.equal(options.includeAuxiliaryWindows, false);
      return windows;
    },
    async closeWindow({ targetWindowId }) {
      operations.push(['close-window', targetWindowId]);
      windows = windows.filter(window => window.id !== targetWindowId);
    },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { nativeHostService,
    BroadcastChannel: projectModeChannel(new Map([[2, 'java'], [9, 'java']])),
    externalCommands: { 'workbench.action.closeFolder': () => operations.push(['close-current']) } });
  const closeItems = workbench.menus.filter(row => row.id === 'file' && row.item.group === '6_close');
  assert.deepEqual(closeItems.map(row => row.item.command.title),
    ['Close Project', 'Connect to Remote…', 'Close All Projects', 'Close Other Projects']);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.closeProject'), true);
  assert.deepEqual(operations, [['close-current']]);
  operations.length = 0;
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.closeOtherProjects'), true);
  assert.deepEqual(operations, [['close-window', 2], ['close-window', 9]]);
  assert.deepEqual(windows.map(window => window.id), [4, 5]);
  operations.length = 0;
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.closeAllProjects'), true);
  assert.deepEqual(operations, [['close-current']]);
  const database = createWorkbench('datagrip', false, 1, [], { nativeHostService,
    externalCommands: { 'workbench.action.closeFolder': () => operations.push(['close-current-database']) } });
  assert.equal(await database.commands.executeCommand('rocketbrain.desktop.closeAllProjects'), false);
  assert.equal(await database.commands.executeCommand('rocketbrain.desktop.closeProject'), true);
  assert.deepEqual(operations, [['close-current'], ['close-current-database']]);
  assert.deepEqual(windows.map(window => window.id), [4, 5]);
});

test('Close All Projects stops after an unsaved project vetoes its close', async () => {
  const operations = [];
  const nativeHostService = { windowId: 5,
    async getWindows() { return [
      { id: 2, title: 'Billing', workspace: { id: 'billing' }, dirty: true },
      { id: 5, title: 'Orders', workspace: { id: 'orders' } },
      { id: 9, title: 'Inventory', workspace: { id: 'inventory' } },
    ]; },
    async closeWindow({ targetWindowId }) { operations.push(['close-window', targetWindowId]); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { nativeHostService,
    BroadcastChannel: projectModeChannel(new Map([[2, 'java'], [9, 'java']])),
    externalCommands: { 'workbench.action.closeFolder': () => operations.push(['close-current']) } });
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.closeAllProjects'), false);
  assert.deepEqual(operations, [['close-window', 2]]);
});

test('Close All Projects excludes DataGrip, unknown, and already closed windows', async () => {
  const operations = [];
  let windows = [
    { id: 2, workspace: { id: 'java' } },
    { id: 5, workspace: { id: 'current' } },
    { id: 7, workspace: { id: 'database' } },
    { id: 9, workspace: { id: 'unknown' } },
    { id: 12, workspace: { id: 'just-closed' } },
  ];
  const nativeHostService = { windowId: 5,
    async getWindows() { return windows; },
    async closeWindow({ targetWindowId }) {
      operations.push(['close-window', targetWindowId]);
      windows = windows.filter(window => window.id !== targetWindowId);
    },
  };
  const BroadcastChannel = projectModeChannel(new Map([[2, 'java'], [7, 'database'], [12, 'java']]), id => {
    if (id === 12) windows = windows.filter(window => window.id !== 12);
  });
  const workbench = createWorkbench('intellij', false, 1, [], { nativeHostService, BroadcastChannel,
    externalCommands: { 'workbench.action.closeFolder': () => operations.push(['close-current']) } });
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.closeAllProjects'), false);
  assert.deepEqual(operations, [['close-window', 2]]);
  assert.deepEqual(windows.map(window => window.id), [5, 7, 9]);
  assert.equal(workbench.events.some(event => event[0] === 'warn' &&
    event[1] === 'Some project windows could not be verified and were left open.'), true);
});

test('Editor Tabs restores the prior placement when native tab visibility rejects Apply', async () => {
  const placementKey = 'rocketbrain.workbench.editorTabPlacement';
  const defaults = new Map([['workbench.editor.showTabs', 'multiple'], [placementKey, 'top']]);
  const user = new Map(), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key) }),
    async updateValue(key, value, target) {
      writes.push([key, value, target]);
      if (key === 'workbench.editor.showTabs') throw new Error('native setting unavailable');
      if (value === undefined) user.delete(key); else user.set(key, value);
    },
  };
  const host = createWorkbench('intellij', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await host.commands.executeCommand('rocketbrain.desktop.configureEditorTabs');
  const dialog = host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const placement = descendants(dialog).find(element => element.attributes.get('aria-label') === 'Tab placement');
  placement.value = 'bottom'; placement.listeners.get('change')();
  descendants(dialog).find(element => element.tag === 'button' && element.textContent === 'Apply').click();
  await flush();
  assert.deepEqual(writes, [[placementKey, 'bottom', 2], ['workbench.editor.showTabs', 'multiple', 2], [placementKey, undefined, 2]]);
  assert.equal(user.has(placementKey), false);
  assert.ok(host.root.querySelector('.rb-settings-backdrop'));
});

test('Editor Tabs stages left and right placement with side width and restores saved choices', async () => {
  const placementKey = 'rocketbrain.workbench.editorTabPlacement';
  const widthKey = 'rocketbrain.workbench.editorSideTabWidth';
  const defaults = new Map([['workbench.editor.showTabs', 'multiple'], [placementKey, 'top'], [widthKey, 220]]);
  const user = new Map(), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); user.set(key, value); },
  };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = host => host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = (host, label) => descendants(dialog(host)).find(element => element.attributes.get('aria-label') === label);
  const button = (host, label) => descendants(dialog(host)).find(element => element.tag === 'button' && element.textContent === label);
  const host = createWorkbench('intellij', false, 1, [], { configurationService });
  await host.commands.executeCommand('rocketbrain.desktop.configureEditorTabs');
  field(host, 'Tab placement').value = 'left'; field(host, 'Tab placement').listeners.get('change')();
  field(host, 'Side tab width').value = '300'; field(host, 'Side tab width').listeners.get('input')();
  button(host, 'Cancel').click();
  assert.deepEqual(writes, []);
  await host.commands.executeCommand('rocketbrain.desktop.configureEditorTabs');
  field(host, 'Tab placement').value = 'right'; field(host, 'Tab placement').listeners.get('change')();
  field(host, 'Side tab width').value = '300'; field(host, 'Side tab width').listeners.get('input')();
  button(host, 'OK').click(); await flush();
  assert.deepEqual(writes, [[placementKey, 'right', 2], ['workbench.editor.showTabs', 'multiple', 2], [widthKey, 300, 2]]);
  const restored = createWorkbench('datagrip', false, 1, [], { configurationService });
  await restored.commands.executeCommand('rocketbrain.desktop.configureEditorTabs');
  assert.equal(field(restored, 'Tab placement').value, 'right');
  assert.equal(field(restored, 'Side tab width').value, '300');
});

test('Editor Tabs close selection stages Cancel, applies to the core setting and restores', async () => {
  const key = 'rocketbrain.workbench.editorTabCloseSelection';
  const defaults = new Map([[key, 'native']]);
  const user = new Map(), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: name => ({ defaultValue: defaults.get(name), userValue: user.get(name) }),
    getValue: name => name === 'workbench.editor.focusRecentEditorAfterClose' ? false : undefined,
    async updateValue(name, value, target) { writes.push([name, value, target]); user.set(name, value); },
  };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = host => host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = host => descendants(dialog(host)).find(element =>
    element.attributes.get('aria-label') === 'When the current tab is closed, activate');
  const button = (host, label) => descendants(dialog(host)).find(element =>
    element.tag === 'button' && element.textContent === label);
  const host = createWorkbench('intellij', false, 1, [], { configurationService });
  await host.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  assert.equal(field(host).value, 'right');
  field(host).value = 'left'; field(host).listeners.get('change')();
  button(host, 'Cancel').click();
  assert.deepEqual(writes, []);
  await host.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  field(host).value = 'recent'; field(host).listeners.get('change')();
  button(host, 'Apply').click(); await flush();
  assert.deepEqual(writes, [[key, 'recent', 2]]);
  assert.equal(field(host).value, 'recent');
  button(host, 'OK').click(); await flush();
  const restored = createWorkbench('datagrip', false, 1, [], { configurationService });
  await restored.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  assert.equal(field(restored).value, 'recent');
});

test('Editor Tabs limit stages a per-group core limit and keeps the unavailable policy disabled', async () => {
  const defaults = new Map([
    ['workbench.editor.limit.value', 10], ['workbench.editor.limit.enabled', true],
    ['workbench.editor.limit.perEditorGroup', true], ['workbench.editor.limit.excludeDirty', false],
    ['workbench.editor.showTabs', 'multiple'], ['rocketbrain.workbench.editorTabPlacement', 'top'],
    ['rocketbrain.workbench.editorTabLimitPolicy', 'close-unchanged'],
  ]);
  const user = new Map(), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key) }),
    getValue: key => user.get(key) ?? defaults.get(key),
    async updateValue(key, value, target) { writes.push([key, value, target]);
      if (value === undefined) user.delete(key); else user.set(key, value); },
  };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const host = createWorkbench('intellij', false, 1, [], { configurationService });
  const dialog = () => host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await host.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  assert.equal(field('Tab limit').value, '10');
  assert.equal(field('When tabs exceed the limit').value, 'close-unchanged');
  assert.equal(field('When tabs exceed the limit').children[1].disabled, true);
  field('Tab limit').value = '3'; field('Tab limit').listeners.get('input')();
  button('Cancel').click();
  assert.deepEqual(writes, []);
  await host.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  field('Tab limit').value = '2.5'; field('Tab limit').listeners.get('input')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, []);
  field('Tab limit').value = '3'; field('Tab limit').listeners.get('input')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [
    ['workbench.editor.limit.enabled', false, 2],
    ['workbench.editor.limit.perEditorGroup', true, 2],
    ['workbench.editor.limit.excludeDirty', false, 2],
    ['workbench.editor.limit.value', 3, 2],
    ['workbench.editor.showTabs', 'multiple', 2],
    ['workbench.editor.limit.enabled', true, 2],
  ]);
	field('Tab limit').value = '1'; field('Tab limit').listeners.get('input')();
	button('Apply').click(); await flush();
	assert.equal(user.get('workbench.editor.showTabs'), 'none');
	assert.equal(field('Tab placement').value, 'top');
	field('Tab limit').value = '3'; field('Tab limit').listeners.get('input')();
	button('Apply').click(); await flush();
	assert.equal(user.get('workbench.editor.showTabs'), 'multiple');
  const restored = createWorkbench('datagrip', false, 1, [], { configurationService });
  await restored.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  const restoredField = descendants(restored.root.querySelector('.rb-settings-backdrop')?.children[0])
    .find(element => element.attributes.get('aria-label') === 'Tab limit');
  assert.equal(restoredField.value, '3');
});

test('failed tab limit write restores the earlier core settings without enforcing an interim limit', async () => {
  const defaults = new Map([
    ['workbench.editor.limit.value', 10], ['workbench.editor.limit.enabled', true],
    ['workbench.editor.limit.perEditorGroup', true], ['workbench.editor.limit.excludeDirty', false],
  ]);
  const user = new Map(), writes = [];
  let failEnable = true;
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key) }),
    getValue: key => user.get(key) ?? defaults.get(key),
    async updateValue(key, value, target) {
      writes.push([key, value, target]);
      if (key === 'workbench.editor.limit.enabled' && value === true && failEnable) {
        failEnable = false; throw new Error('blocked');
      }
      if (value === undefined) user.delete(key); else user.set(key, value);
    },
  };
  const host = createWorkbench('intellij', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = () => descendants(dialog()).find(element => element.attributes.get('aria-label') === 'Tab limit');
  const apply = () => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === 'Apply');
  await host.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  field().value = '3'; field().listeners.get('input')();
  apply().click(); await flush();
  assert.equal(user.size, 0);
  assert.ok(writes.some(([key, value]) => key === 'workbench.editor.limit.value' && value === 3));
  assert.equal(writes.at(-1)[0], 'workbench.editor.limit.enabled');
  assert.equal(writes.at(-1)[1], undefined);
  assert.ok(dialog());
});

test('Editor Tabs limit edits the current project override at workspace scope', async () => {
  const defaults = new Map([
    ['workbench.editor.limit.value', 10], ['workbench.editor.limit.enabled', true],
    ['workbench.editor.limit.perEditorGroup', true], ['workbench.editor.limit.excludeDirty', false],
    ['workbench.editor.showTabs', 'multiple'], ['rocketbrain.workbench.editorTabPlacement', 'top'],
  ]);
  const user = new Map(), workspace = new Map([['workbench.editor.limit.value', 2]]), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key), workspaceValue: workspace.get(key) }),
    getValue: key => workspace.get(key) ?? user.get(key) ?? defaults.get(key),
    async updateValue(key, value, target) {
      writes.push([key, value, target]);
      const values = target === 5 ? workspace : user;
      if (value === undefined) values.delete(key); else values.set(key, value);
    },
  };
  const host = createWorkbench('intellij', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await host.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
  assert.equal(field('Tab limit').value, '10');
  const scope = field('Settings scope'); scope.value = '5'; scope.listeners.get('change')();
  assert.equal(field('Tab limit').value, '2');
  field('Tab limit').value = '3'; field('Tab limit').listeners.get('input')();
  button('Apply').click(); await flush();
  assert.equal(workspace.get('workbench.editor.limit.value'), 3);
  assert.equal(user.has('workbench.editor.limit.value'), false);
  assert.ok(writes.every(([, , target]) => target === 5));
});

test('DataGrip Smart Keys stages host editor behavior and applies only selected application settings', async () => {
  const defaults = new Map([
    ['editor.autoClosingBrackets', 'languageDefined'],
    ['editor.autoClosingQuotes', 'languageDefined'],
    ['editor.autoSurround', 'languageDefined'],
  ]);
  const user = new Map([['editor.autoClosingQuotes', 'always']]);
  const writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); user.set(key, value); },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = host => host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = (host, predicate) => descendants(dialog(host)).find(predicate);
  const button = (host, label) => find(host, element => element.tag === 'button' && element.textContent === label);
  const field = (host, label) => find(host, element => element.attributes.get('aria-label') === label);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-smart-keys' });
  assert.ok(find(workbench, element => element.attributes.get('aria-label') === 'Editor > General > Smart Keys'));
  assert.ok(find(workbench, element => element.textContent === 'Editor › General › Smart Keys'));
  assert.equal(field(workbench, 'Settings scope'), undefined, 'Smart Keys are application settings');
  assert.equal(field(workbench, 'Insert pair brackets (), [], {}').checked, true);
  assert.equal(field(workbench, 'Insert pair quote').checked, true,
    'an existing always mode is preserved as an enabled option');
  assert.equal(field(workbench, 'Surround selection on typing quote or brace').checked, true);
  field(workbench, 'Insert pair brackets (), [], {}').checked = false;
  field(workbench, 'Insert pair brackets (), [], {}').listeners.get('change')();
  button(workbench, 'Cancel').click();
  assert.deepEqual(writes, []);
  assert.equal(user.has('editor.autoClosingBrackets'), false);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-smart-keys' });
  field(workbench, 'Insert pair brackets (), [], {}').checked = false;
  field(workbench, 'Insert pair brackets (), [], {}').listeners.get('change')();
  field(workbench, 'Surround selection on typing quote or brace').checked = false;
  field(workbench, 'Surround selection on typing quote or brace').listeners.get('change')();
  button(workbench, 'Apply').click(); await flush();
  assert.deepEqual(writes, [
    ['editor.autoClosingBrackets', 'never', 2],
    ['editor.autoSurround', 'never', 2],
  ]);
  assert.equal(user.get('editor.autoClosingQuotes'), 'always',
    'applying another Smart Key must not reset a pre-existing editor strategy');
  assert.equal(field(workbench, 'Insert pair brackets (), [], {}').checked, false);
  button(workbench, 'OK').click(); await flush();

  const reopened = createWorkbench('datagrip', false, 1, [], { configurationService });
  await reopened.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-smart-keys' });
  assert.equal(field(reopened, 'Insert pair brackets (), [], {}').checked, false);
  assert.equal(field(reopened, 'Surround selection on typing quote or brace').checked, false);
  field(reopened, 'Insert pair brackets (), [], {}').checked = true;
  field(reopened, 'Insert pair brackets (), [], {}').listeners.get('change')();
  button(reopened, 'OK').click(); await flush();
  assert.deepEqual(writes.at(-1), ['editor.autoClosingBrackets', 'languageDefined', 2]);

  const java = createWorkbench('intellij', false, 1, [], { configurationService });
  await java.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-general' });
  assert.equal(button(java, 'Smart Keys'), undefined, 'the DataGrip page is not shown in Java mode');
});

test('DataGrip Code Folding stages arrow visibility and Java import folding until Apply', async () => {
  const defaults = new Map([
    ['editor.showFoldingControls', 'mouseover'],
    ['editor.foldingImportsByDefault', false],
  ]);
  const user = new Map(), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); user.set(key, value); },
  };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = host => host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = (host, predicate) => descendants(dialog(host)).find(predicate);
  const button = (host, label) => find(host, element => element.tag === 'button' && element.textContent === label);
  const field = (host, label) => find(host, element => element.attributes.get('aria-label') === label);
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-general' });
  assert.equal(button(workbench, 'Code Folding').attributes.get('aria-label'),
    'Editor > General > Code Folding');
  button(workbench, 'Code Folding').click();
  assert.ok(find(workbench, element => element.textContent === 'Editor › General › Code Folding'));
  assert.equal(field(workbench, 'Settings scope'), undefined);
  assert.equal(field(workbench, 'Show code folding arrows').checked, true);
  assert.equal(field(workbench, 'Show code folding arrows mode').value, 'mouseover');
  assert.equal(field(workbench, 'Imports').checked, false);
  assert.equal(field(workbench, 'Show bottom arrows').disabled, true);
  field(workbench, 'Show code folding arrows mode').value = 'always';
  field(workbench, 'Show code folding arrows mode').listeners.get('change')();
  field(workbench, 'Imports').checked = true;
  field(workbench, 'Imports').listeners.get('change')();
  button(workbench, 'Cancel').click();
  assert.deepEqual(writes, []);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-code-folding' });
  field(workbench, 'Show code folding arrows').checked = false;
  field(workbench, 'Show code folding arrows').listeners.get('change')();
  assert.equal(field(workbench, 'Show code folding arrows mode').disabled, true);
  button(workbench, 'Apply').click(); await flush();
  assert.deepEqual(writes, [['editor.showFoldingControls', 'never', 2]]);
  assert.equal(field(workbench, 'Show code folding arrows').checked, false);
  assert.equal(field(workbench, 'Show code folding arrows mode').disabled, true);
  field(workbench, 'Show code folding arrows').checked = true;
  field(workbench, 'Show code folding arrows').listeners.get('change')();
  field(workbench, 'Show code folding arrows mode').value = 'always';
  field(workbench, 'Show code folding arrows mode').listeners.get('change')();
  field(workbench, 'Imports').checked = true;
  field(workbench, 'Imports').listeners.get('change')();
  button(workbench, 'OK').click(); await flush();
  assert.deepEqual(writes.slice(1), [
    ['editor.showFoldingControls', 'always', 2],
    ['editor.foldingImportsByDefault', true, 2],
  ]);
  assert.equal(dialog(workbench), undefined);

  const reopened = createWorkbench('datagrip', false, 1, [], { configurationService });
  await reopened.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-code-folding' });
  assert.equal(field(reopened, 'Show code folding arrows').checked, true);
  assert.equal(field(reopened, 'Show code folding arrows mode').value, 'always');
  assert.equal(field(reopened, 'Imports').checked, true);
  button(reopened, 'Cancel').click();

  const java = createWorkbench('intellij', false, 1, [], { configurationService });
  await java.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-general' });
  assert.equal(button(java, 'Code Folding'), undefined, 'the DataGrip page stays in database mode');
});

test('DataGrip File Colors stages a local scope color and applies it to the active project tab', async () => {
  const profileStorage = new Map();
  const folder = { name: 'demo', uri: { scheme: 'file', authority: '', path: '/workspace/demo' } };
  const resource = { scheme: 'file', authority: '', path: '/workspace/demo/src/query.sql' };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    profileStorage, workspaceFolders: [folder], activeEditor: { resource }
  });
  const document = workbench.root.ownerDocument;
  const activeTab = document.createElement('div'); activeTab.style.backgroundColor = 'initial';
  const nativeQuery = workbench.root.querySelectorAll.bind(workbench.root);
  workbench.root.querySelectorAll = selector => selector.includes('.tab.active') ? [activeTab] : nativeQuery(selector);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const stored = () => [...profileStorage].filter(([key]) => key.startsWith('rocketbrain.workbench.fileColors.v1:'));

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-colors' });
  await flush();
  assert.equal(field('Enable file colors').checked, true);
  assert.equal(field('Use in editor tabs').checked, true);
  assert.equal(field('Use in project view').disabled, true);
  assert.ok(button('Manage Scopes…'), 'the scope-management entry stays in the File Colors page');
  button('Add').click();
  assert.equal(field('Color for Files').value, '#b8cbe8');
  field('Color for Files').value = '#3377aa';
  field('Color for Files').listeners.get('change')();
  assert.deepEqual(stored(), []);
  assert.equal(activeTab.style.backgroundColor, 'initial', 'staged color is not painted');
  button('Cancel').click();
  assert.deepEqual(stored(), []);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-colors' });
  button('Add').click();
  field('Color for Files').value = '#3377aa';
  field('Color for Files').listeners.get('change')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored().length, 1);
  assert.deepEqual(JSON.parse(stored()[0][1]).associations, [{ scopeId: 'files', color: '#3377aa' }]);
  assert.equal(activeTab.style.backgroundColor, '#3377aa');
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
});

test('File Properties is in the File menu and File Types settings stage, apply, cancel, and reopen', async () => {
  let stored = [{ pattern: '*.legacy', mode: 'text' }];
  const replaceCalls = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.project.fileTypesState': () => ({ entries: JSON.parse(JSON.stringify(stored)) }),
    'rocketbrain.project.fileTypesReplace': request => {
      assert.deepEqual(JSON.parse(JSON.stringify(request.expected)), stored);
      replaceCalls.push(JSON.parse(JSON.stringify(request.entries)));
      stored = JSON.parse(JSON.stringify(request.entries));
      return { status: 'saved', entries: stored };
    },
  } });
  const file = workbench.menus.find(row => row.id === 'file' && row.item.title === 'File Properties');
  assert.ok(file, 'File Properties is a File menu submenu');
  const subId = typeof file.item.submenu === 'string' ? file.item.submenu : file.item.submenu?.id;
  assert.ok(workbench.menus.some(row => (typeof row.id === 'string' ? row.id : row.id?.id) === subId &&
    row.item.command?.id === 'rocketbrain.project.associateFileType'));
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const list = () => descendants(dialog()).find(element => element.className.includes('rb-file-types-select'));
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-types' });
  await flush();
  assert.ok(descendants(dialog()).some(element => element.textContent === 'Editor › File Types'));
  assert.ok(list().children.some(option => option.textContent.includes('*.legacy')));
  field('File name pattern').value = '*.draft'; field('File type').value = 'java';
  button('Add').click();
  assert.equal(replaceCalls.length, 0, 'Add is staged');
  button('Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-types' });
  await flush();
  assert.equal(list().children.length, 1, 'Cancel discarded the staged pattern');
  field('File name pattern').value = '*.draft'; field('File type').value = 'java';
  button('Add').click();
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.length, 2);
  assert.deepEqual(stored[1], { pattern: '*.draft', mode: 'ide', language: 'java' });
  button('Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-types' });
  await flush();
  assert.ok(list().children.some(option => option.textContent.includes('*.draft')), 'Apply survives reopen');
  list().value = '1'; list().listeners.get('change')();
  field('File name pattern').value = '*.renamed'; button('Edit').click();
  assert.equal(stored[1].pattern, '*.draft', 'Edit is staged');
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored[1].pattern, '*.renamed');
  list().value = '1'; list().listeners.get('change')(); button('Remove').click();
  button('Apply').click(); await flush(); await flush();
  assert.deepEqual(stored, [{ pattern: '*.legacy', mode: 'text' }]);
  button('Cancel').click();
});

test('File Types Settings keeps a failed write staged and reports unavailable extension state once', async () => {
  let loads = 0;
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.project.fileTypesState': () => { loads++; throw Error('extension not ready'); },
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-types' });
  await flush(); await flush();
  assert.equal(loads, 1, 'a failed state query does not trigger a render loop');
  const dialog = workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  assert.ok(descendants(dialog).some(element => String(element.textContent).includes('extension not ready')));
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
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-colors' });
  await flush(); await flush();
  button('Add').click();
  field('Color for Files').value = '#cc5544'; field('Color for Files').listeners.get('change')();
  button('Add').click();
  field('Color for SQL files').value = '#2255bb'; field('Color for SQL files').listeners.get('change')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(activeTab.style.backgroundColor, '#2255bb');
  assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1))),
    { scopeId: 'scope:sql', relativePath: 'src/query.sql', expectedRevision: 1 });
  const list = descendants(dialog()).find(element => element.className === 'rb-file-colors-list');
  list.children[1].children.find(element => element.tag === 'button' && element.textContent === 'Up').click();
  button('Apply').click(); await flush(); await flush();
  assert.equal(activeTab.style.backgroundColor, '#cc5544', 'the final matching association wins');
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
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-colors' });
  await flush(); await flush();
  field('Scope to color').value = 'scope:sql';
  button('Add').click();
  field('Color for SQL files').value = '#2255bb'; field('Color for SQL files').listeners.get('change')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(activeTab.style.backgroundColor, '#2255bb');
  button('Manage Scopes…').click(); await flush(); await flush();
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
  const workbench = createWorkbench('datagrip', false, 1, [], {
    profileStorage: new Map(), externalCommands
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-colors' });
  await flush(); await flush();
  const scopeChoice = field('Scope to color');
  assert.ok(scopeChoice.children.some(option => option.value === 'scope:s32'));
  scopeChoice.value = 'scope:s32';
  button('Add').click();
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
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-colors' });
  await flush(); await flush();
  button('Add').click();
  field('Color for Files').value = '#cc5544'; field('Color for Files').listeners.get('change')();
  field('Scope to color').value = 'scope:sql'; button('Add').click();
  field('Color for SQL files').value = '#2255bb'; field('Color for SQL files').listeners.get('change')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(activeTab.style.backgroundColor, '#2255bb');
  button('Manage Scopes…').click(); await flush(); await flush();
  button('Remove Scope').click(); button('Apply').click(); await flush(); await flush();
  assert.equal(activeTab.style.backgroundColor, '#cc5544');
});

test('Keymap exposes active bindings and Menus stages real toolbar edits while Advanced lists its remaining limit', async () => {
  const workbench = createWorkbench('intellij');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('Keymap: Windows')));
  assert.ok(find(element => element.attributes.get('aria-label') === 'Search actions and shortcuts'));
  assert.equal(button('Apply').disabled, true);
  button('Menus and Toolbars').click();
  assert.ok(button('Java Main Toolbar'));
  assert.ok(button('Add…'));
  assert.ok(button('Main Menu'));
  button('Main Menu').click();
  assert.ok(button('View'));
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('Registered Main Menu actions')));
  button('Advanced Settings').click();
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('Other advanced options are not available')));
  assert.ok(find(element => element.attributes.get('aria-label') ===
    "Perform 'Hide All Tool Windows' / 'Restore Windows' with double-click on editor tab"));
  assert.equal(button('Apply').disabled, true);
});

test('Advanced Settings editor tab double click stages, applies, restores, and avoids tab actions', async () => {
  const key = 'rocketbrain.workbench.hideToolWindowsOnEditorTabDoubleClick.v1';
  const label = "Perform 'Hide All Tool Windows' / 'Restore Windows' with double-click on editor tab";
  const profileStorage = new Map();
  const workbench = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = text => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === text);
  const field = () => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const buildEditorTab = (host, partClass = 'part editor') => {
    const document = host.root.ownerDocument;
    const part = document.createElement('div'); part.className = partClass;
    const group = document.createElement('div'); group.className = 'editor-group-container';
    const title = document.createElement('div'); title.className = 'title';
    const tabs = document.createElement('div'); tabs.className = 'tabs-container';
    const tab = document.createElement('div'); tab.className = 'tab active';
    const text = document.createElement('span'); text.className = 'tab-label';
    const actions = document.createElement('div'); actions.className = 'tab-actions';
    const close = document.createElement('button'); close.tagName = 'BUTTON';
    actions.append(close); tab.append(text, actions); tabs.append(tab);
    title.append(tabs); group.append(title); part.append(group); host.root.append(part);
    return { text, close, tab };
  };
  const fire = (host, target) => {
    const result = { prevented: false, stopped: false };
    host.root.listeners.get('dblclick')({ button: 0, target,
      preventDefault() { result.prevented = true; },
      stopImmediatePropagation() { result.stopped = true; } });
    return result;
  };
  const tab = buildEditorTab(workbench);
  await flush();
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.deepEqual(fire(workbench, tab.text), { prevented: false, stopped: false });
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'advanced-settings' });
  assert.equal(field().checked, false);
  field().checked = true; field().listeners.get('change')();
  assert.equal(button('Apply').disabled, false);
  button('Cancel').click();
  assert.equal(profileStorage.has(key), false);
  assert.deepEqual(fire(workbench, tab.text), { prevented: false, stopped: false });

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'advanced-settings' });
  field().checked = true; field().listeners.get('change')();
  button('Apply').click(); await flush();
  assert.equal(profileStorage.get(key), 'true');
  assert.equal(field().checked, true);
  button('Cancel').click();
  assert.deepEqual(fire(workbench, tab.close), { prevented: false, stopped: false });
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  const panelTab = buildEditorTab(workbench, 'part panel');
  assert.deepEqual(fire(workbench, panelTab.text), { prevented: false, stopped: false });
  assert.deepEqual(fire(workbench, tab.text), { prevented: true, stopped: true });
  await flush();
  assert.equal(workbench.visible.size, 0);
  assert.deepEqual(fire(workbench, tab.text), { prevented: true, stopped: true });
  await flush();
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');

  const restored = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']], { profileStorage });
  await flush();
  const restoredTab = buildEditorTab(restored);
  assert.deepEqual(fire(restored, restoredTab.text), { prevented: true, stopped: true });
  await flush();
  assert.equal(restored.visible.size, 0, 'the setting survives a new window');
});

test('Menus and Toolbars edits change the real header only after Apply and survive a new window', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const javaToolbar = () => workbench.header.children.find(element => element.className === 'rb-workbench-actions');
  const labels = () => javaToolbar().children.map(element => element.attributes.get('aria-label') || element.textContent);
  const original = labels();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Run Java').click(); button('Remove').click();
  assert.deepEqual(labels(), original, 'a draft must not modify the header');
  button('Cancel').click();
  assert.deepEqual(labels(), original);
  assert.equal(profileStorage.has('rocketbrain.workbench.mainToolbar.v1'), false);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Run Java').click(); button('Add…').click();
  assert.ok(field('Add Action'));
  button('Build').click();
  button('Move Up').click();
  button('Build').click(); button('Edit Icon…').click();
  field('Action icon').value = 'beaker'; button('Use Icon').click();
  assert.deepEqual(labels(), original);
  button('Apply').click(); await flush();
  assert.equal(dialog() !== undefined, true, 'Apply keeps Settings open');
  assert.deepEqual(labels().slice(0, 4), ['Build', 'Run Java', 'Debug Java', 'Stop']);
  assert.match(javaToolbar().children[0].children[0].className, /codicon-beaker/);
  javaToolbar().children[0].click(); await flush();
  assert.ok(workbench.events.some(event => event[0] === 'command' && event[1] === 'rocketbrain.java.workbench.build'),
    'the new header button must run its action');
  button('OK').click(); await flush();
  assert.equal(dialog(), undefined);
  const saved = JSON.parse(profileStorage.get('rocketbrain.workbench.mainToolbar.v1'));
  assert.deepEqual(saved.java.slice(0, 4), ['Build', 'Run Java', 'Debug Java', 'Stop']);
  assert.equal(saved.icons['java:Build'], 'beaker');

  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.deepEqual(labels().slice(0, 4), ['Build', 'Run Java', 'Debug Java', 'Stop']);
  assert.match(javaToolbar().children[0].children[0].className, /codicon-beaker/);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Restore Actions…').click(); button('Restore Selected Toolbar').click();
  assert.deepEqual(labels().slice(0, 4), ['Build', 'Run Java', 'Debug Java', 'Stop']);
  button('Apply').click(); await flush();
  assert.deepEqual(labels(), original);
});

test('Main Toolbar catalog adds IDE actions in each mode, filters choices, and rejects foreign saved actions', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const toolbar = (index) => workbench.header.children.filter(element => element.className === 'rb-workbench-actions')[index];
  const labels = index => toolbar(index).children.map(element => element.attributes.get('aria-label') || element.textContent);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Add…').click();
  assert.ok(button('Extract Method'), 'Java editor actions appear beyond the original six');
  assert.equal(button('Open Command Palette'), undefined, 'Code OSS-only commands stay out of the catalog');
  const search = field('Search toolbar actions');
  search.value = 'Rebuild'; search.listeners.get('input')();
  assert.ok(button('Rebuild Project'));
  assert.equal(button('Extract Method'), undefined, 'catalog search narrows the visible choices');
  button('Rebuild Project').click();
  button('Move Up').click();
  button('Rebuild Project').click(); button('Edit Icon…').click();
  field('Action icon').value = 'history'; button('Use Icon').click();
  assert.equal(labels(0).includes('Rebuild Project'), false, 'draft does not change the header');
  button('Database Main Toolbar').click(); button('Add…').click();
  assert.ok(button('Query History'));
  button('Query History').click();
  button('Common Main Toolbar').click(); button('Add…').click();
  button('Show Bookmarks').click();
  button('Apply').click(); await flush();
  assert.ok(labels(0).includes('Rebuild Project'));
  assert.deepEqual(labels(0).slice(0, 4), ['Run Java', 'Debug Java', 'Rebuild Project', 'Stop']);
  assert.match(toolbar(0).children[2].children[0].className, /codicon-history/);
  assert.ok(labels(1).includes('Query History'));
  const common = workbench.header.children.find(element => element.className === 'rb-workbench-utilities');
  assert.ok(common.children.some(element => element.attributes.get('aria-label') === 'Show Bookmarks'));
  toolbar(0).children.find(element => element.attributes.get('aria-label') === 'Rebuild Project').click();
  await flush();
  assert.ok(workbench.events.some(([kind, id]) => kind === 'command' && id === 'rocketbrain.java.workbench.rebuildProject'));
  const saved = JSON.parse(profileStorage.get('rocketbrain.workbench.mainToolbar.v1'));
  assert.ok(saved.java.includes('Rebuild Project'));
  assert.equal(saved.icons['java:Rebuild Project'], 'history');
  assert.ok(saved.database.includes('Query History'));
  assert.ok(saved.common.includes('Show Bookmarks'));
  saved.java.push('Open Command Palette');
  profileStorage.set('rocketbrain.workbench.mainToolbar.v1', JSON.stringify(saved));
  workbench = createWorkbench('datagrip', false, 1, [], { profileStorage });
  assert.ok(labels(1).includes('Query History'));
  assert.equal(labels(0).includes('Open Command Palette'), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Database Main Toolbar').click(); button('Restore Actions…').click();
  button('Restore Selected Toolbar').click(); button('Apply').click(); await flush();
  assert.equal(labels(1).includes('Query History'), false);
  assert.ok(labels(0).includes('Rebuild Project'), 'restoring Database preserves the Java layout');
});

test('Main Menu edits stage View and Appearance actions, apply to the actual menus, and persist', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const visibleItems = menu => workbench.menuRegistry.getMenuItems(menu)
    .filter(item => !item.when || item.when.evaluate({ getValue: key => workbench.contextValue(key) }));
  const ids = menu => visibleItems(menu).filter(item => item.command).map(item => item.command.id);
  const toolbarAction = 'rocketbrain.desktop.toggleToolbar';
  assert.ok(ids('appearance').includes(toolbarAction));

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Main Menu').click(); button('View › Appearance').click();
  button('Toolbar').click(); button('Remove').click();
  assert.ok(ids('appearance').includes(toolbarAction), 'a draft must not change View > Appearance');
  button('Cancel').click();
  assert.equal(profileStorage.has('rocketbrain.workbench.mainMenu.v1'), false);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Main Menu').click(); button('View › Appearance').click();
  button('Toolbar').click(); button('Remove').click();
  button('Apply').click(); await flush();
  assert.ok(dialog(), 'Apply leaves Settings open');
  assert.equal(ids('appearance').includes(toolbarAction), false);
  button('View').click(); button('Add…').click();
  button('Toolbar').click(); button('Move Up').click();
  assert.equal(ids('view').includes(toolbarAction), false, 'the second draft waits for Apply');
  button('OK').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.ok(ids('view').includes(toolbarAction), 'View gains a working action');
  assert.equal(visibleItems('view').at(-2)?.command?.id, toolbarAction,
    'Move Up changes the resulting View menu order');
  assert.equal(ids('appearance').includes(toolbarAction), false);
  assert.ok(profileStorage.has('rocketbrain.workbench.mainMenu.v1'));

  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.ok(ids('view').includes(toolbarAction), 'menu changes survive a new window');
  assert.equal(ids('appearance').includes(toolbarAction), false);
  const viewToolbarAction = visibleItems('view').find(item => item.command?.id === toolbarAction);
  assert.equal(viewToolbarAction?.command?.title, 'Toolbar');
  assert.equal(workbench.root.classList.contains('rb-toolbar-hidden'), false);
  await workbench.commands.executeCommand(viewToolbarAction.command.id);
  assert.equal(workbench.root.classList.contains('rb-toolbar-hidden'), true,
    'the action added under View must trigger the real toolbar toggle');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Main Menu').click(); button('Restore Actions…').click(); button('Restore All Menus').click();
  assert.ok(ids('view').includes(toolbarAction), 'Restore is a draft until Apply');
  button('Apply').click(); await flush();
  assert.equal(ids('view').includes(toolbarAction), false);
  assert.ok(ids('appearance').includes(toolbarAction));
  button('View › Appearance').click(); button('Toolbar').click(); button('Remove').click();
  button('Apply').click(); await flush();
  assert.equal(ids('appearance').includes(toolbarAction), false);
  button('Restore Actions…').click(); button('Restore Selected Menu').click();
  assert.equal(ids('appearance').includes(toolbarAction), false, 'selected restore is staged');
  button('Apply').click(); await flush();
  assert.ok(ids('appearance').includes(toolbarAction));
  button('Toolbar').click(); button('Add…').click(); button('Separator').click();
  button('Apply').click(); await flush();
  const appearance = workbench.menuRegistry.getMenuItems('appearance');
  const toolbarIndex = appearance.findIndex(item => item.command?.id === toolbarAction);
  assert.notEqual(appearance[toolbarIndex].group, appearance[toolbarIndex + 1].group,
    'a separator divides the rendered menu groups');
});

test('Main Menu Add Action browses registered categories and searches across them', async () => {
  const workbench = createWorkbench('intellij', false, 1);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = (root, label) => descendants(root).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button(dialog(), 'Main Menu').click(); button(dialog(), 'File').click(); button(dialog(), 'Add…').click();
  const popup = descendants(dialog()).find(element => element.classList.contains('rb-settings-menu-add-popup'));
  const categories = descendants(popup).find(element => element.className === 'rb-settings-menu-add-tree');
  const actions = descendants(popup).find(element => element.className === 'rb-settings-menu-add-actions');
  assert.equal(categories.attributes.get('role'), 'tree');
  assert.equal(actions.attributes.get('role'), 'listbox');
  assert.ok(button(categories, 'View › Appearance'));
  button(categories, 'View › Appearance').click();
  assert.ok(button(actions, 'Toolbar'));
  assert.equal(button(actions, 'Project…'), undefined, 'category selection narrows actions');
  const search = descendants(popup).find(element => element.attributes.get('aria-label') === 'Search menu actions');
  search.value = 'Find…'; search.listeners.get('input')();
  assert.ok(button(actions, 'Find…'), 'search can find an action in another category');
  assert.equal(button(actions, 'Toolbar'), undefined);
  search.value = 'Toolbar'; search.listeners.get('input')();
  button(actions, 'Toolbar').click();
  assert.equal(workbench.menuRegistry.getMenuItems('file').some(item => item.command?.id === 'rocketbrain.desktop.toggleToolbar'), false);
  button(dialog(), 'Apply').click(); await flush();
  assert.ok(workbench.menuRegistry.getMenuItems('file').some(item => item.command?.id === 'rocketbrain.desktop.toggleToolbar'));
});

test('Main Menu Add preserves the selected registered action title across restart', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = (root, label) => descendants(root).find(element => element.tag === 'button' && element.textContent === label);
  const title = () => workbench.menuRegistry.getMenuItems('view')
    .find(item => item.command?.id === 'rocketbrain.desktop.newProjectDialog')?.command?.title;
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button(dialog(), 'Main Menu').click(); button(dialog(), 'View').click(); button(dialog(), 'Add…').click();
  const popup = descendants(dialog()).find(element => element.classList.contains('rb-settings-menu-add-popup'));
  const categories = descendants(popup).find(element => element.className === 'rb-settings-menu-add-tree');
  const actions = descendants(popup).find(element => element.className === 'rb-settings-menu-add-actions');
  button(categories, 'File').click(); button(actions, 'New Project…').click();
  assert.equal(button(dialog(), 'New Project…')?.attributes.get('role'), 'option');
  button(dialog(), 'Apply').click(); await flush();
  assert.equal(title(), 'New Project…');
  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.equal(title(), 'New Project…');
  const spoofed = JSON.parse(profileStorage.get('rocketbrain.workbench.mainMenu.v1'));
  spoofed.view.titles['command:rocketbrain.desktop.newProjectDialog'] = 'Delete Everything';
  profileStorage.set('rocketbrain.workbench.mainMenu.v1', JSON.stringify(spoofed));
  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.equal(title(), 'Project…', 'a saved title must match a registered action title');
});

test('Main Menu Edit Icon stages, applies, persists and restores a real menu action icon', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const icon = () => workbench.menuRegistry.getMenuItems('appearance')
    .find(item => item.command?.id === 'rocketbrain.desktop.toggleToolbar')?.command?.icon?.id;
  const choose = value => {
    button('Main Menu').click(); button('View › Appearance').click(); button('Toolbar').click();
    button('Edit Icon…').click();
    const select = descendants(dialog()).find(element => element.attributes.get('aria-label') === 'Menu action icon');
    select.value = value; button('Use Icon').click();
  };
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  choose('history');
  assert.equal(icon(), undefined, 'draft does not change the native menu');
  button('Cancel').click();
  assert.equal(profileStorage.has('rocketbrain.workbench.mainMenu.v1'), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  choose('history'); button('Apply').click(); await flush();
  assert.equal(icon(), 'history');
  const saved = JSON.parse(profileStorage.get('rocketbrain.workbench.mainMenu.v1'));
  assert.equal(saved.appearance.icons['command:rocketbrain.desktop.toggleToolbar'], 'history');
  button('Cancel').click();
  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.equal(icon(), 'history', 'icon survives a new window');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Main Menu').click(); button('View › Appearance').click(); button('Toolbar').click();
  button('Edit Icon…').click(); button('Use Default Icon').click();
  assert.equal(icon(), 'history');
  button('Apply').click(); await flush();
  assert.equal(icon(), undefined);
  const invalid = JSON.parse(profileStorage.get('rocketbrain.workbench.mainMenu.v1'));
  invalid.appearance.icons['command:rocketbrain.desktop.toggleToolbar'] = 'foreign-icon';
  profileStorage.set('rocketbrain.workbench.mainMenu.v1', JSON.stringify(invalid));
  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.equal(icon(), undefined, 'unsupported saved icons are ignored');
});

test('failed Main Menu persistence retains the draft and leaves View unchanged', async () => {
  const profileStorage = new Map();
  profileStorage.set = (key, value) => {
    if (key === 'rocketbrain.workbench.mainMenu.v1') throw Error('storage failed');
    return Map.prototype.set.call(profileStorage, key, value);
  };
  const workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const appearanceIds = () => workbench.menuRegistry.getMenuItems('appearance')
    .filter(item => item.command).map(item => item.command.id);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Main Menu').click(); button('View › Appearance').click();
  button('Toolbar').click(); button('Remove').click();
  button('Apply').click(); await flush();
  assert.ok(appearanceIds().includes('rocketbrain.desktop.toggleToolbar'));
  assert.equal(button('Apply').disabled, false);
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('storage failed')));
});

test('Main Menu offers registered top-level and nested menus with staged cross-menu actions', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const ids = menu => workbench.menuRegistry.getMenuItems(menu).filter(item => item.command).map(item => item.command.id);
  const toolbarAction = 'rocketbrain.desktop.toggleToolbar';

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Main Menu').click();
  for (const label of ['File', 'Edit', 'View', 'Navigate', 'Code', 'Refactor', 'Build', 'Run', 'Tools',
    'VCS', 'Window', 'Help', 'File › New', 'Edit › Find', 'View › Tool Windows',
    'Refactor › Extract', 'Window › Active Tool Window']) assert.ok(button(label), `${label} is in the menu tree`);
  assert.equal(button('Selection'), undefined);
  assert.equal(button('Terminal'), undefined);
  assert.equal(button('Git'), undefined, 'Git replaces VCS only when a repository is open');
  workbench.updateContext('gitOpenRepositoryCount', '1');
  button('Main Toolbar').click(); button('Main Menu').click();
  assert.ok(button('Git'), 'the active Git root appears after repository context changes');
  assert.equal(button('VCS'), undefined);
  button('File').click(); button('Add…').click(); button('Toolbar').click();
  assert.equal(ids('file').includes(toolbarAction), false, 'Add waits for Apply');
  button('Apply').click(); await flush();
  assert.ok(ids('file').includes(toolbarAction));
  button('Cancel').click();

  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.ok(ids('file').includes(toolbarAction), 'File action persists in a new window');
  const fileToolbar = workbench.menuRegistry.getMenuItems('file').find(item => item.command?.id === toolbarAction);
  await workbench.commands.executeCommand(fileToolbar.command.id);
  assert.equal(workbench.root.classList.contains('rb-toolbar-hidden'), true, 'added action runs');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Main Menu').click(); button('File › New').click();
  const newMenu = { id: 'RocketbrainFileNewMenu' };
  assert.ok(ids(newMenu).includes('rocketbrain.desktop.newProjectDialog'));
  button('Project…').click(); button('Remove').click();
  assert.ok(ids(newMenu).includes('rocketbrain.desktop.newProjectDialog'), 'nested Remove waits for Apply');
  button('Apply').click(); await flush();
  assert.equal(ids(newMenu).includes('rocketbrain.desktop.newProjectDialog'), false);
  button('Restore Actions…').click(); button('Restore Selected Menu').click();
  button('Apply').click(); await flush();
  assert.ok(ids(newMenu).includes('rocketbrain.desktop.newProjectDialog'));
});

test('Main Menu retains mode-dependent entries while another mode saves its menu', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const ids = menu => workbench.menuRegistry.getMenuItems(menu).filter(item => item.command).map(item => item.command.id);
  assert.ok(ids('file').includes('rocketbrain.java.importProject'));
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Main Menu').click(); button('File').click(); button('Import Project…').click(); button('Remove').click();
  button('Apply').click(); await flush();
  assert.equal(ids('file').includes('rocketbrain.java.importProject'), false);
  button('Cancel').click();

  workbench = createWorkbench('datagrip', false, 1, [], { profileStorage });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Main Menu').click(); button('Edit').click(); button('Add…').click(); button('Toolbar').click();
  button('Apply').click(); await flush();
  assert.ok(ids('edit').includes('rocketbrain.desktop.toggleToolbar'));
  button('Cancel').click();

  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.equal(ids('file').includes('rocketbrain.java.importProject'), false,
    'a Java-only hidden action survives a DataGrip save and Java restart');
  assert.ok(ids('edit').includes('rocketbrain.desktop.toggleToolbar'));
});

test('Code, Refactor, Build and Tools main menus execute registered actions and follow the active mode', async () => {
  const workbench = createWorkbench('intellij');
  const menu = id => workbench.menuRegistry.getMenuItems({ id });
  const ids = id => menu(id).filter(item => item.command).map(item => item.command.id);
  const roots = () => workbench.menuRegistry.getMenuItems('main')
    .filter(item => item.submenu).map(item => item.submenu.id ?? item.submenu);
  const code = 'RocketbrainCodeMenu', refactor = 'RocketbrainRefactorMenu';
  const extract = 'RocketbrainRefactorExtractMenu', build = 'RocketbrainBuildMenu';
  const tools = 'RocketbrainToolsMenu';
  assert.deepEqual([code, refactor, build, tools].filter(id => roots().includes(id)),
    [code, refactor, build, tools]);
  const orders = Object.fromEntries(workbench.menuRegistry.getMenuItems('main')
    .filter(item => item.submenu)
    .map(item => [item.submenu.id ?? item.submenu, item.order]));
  assert.deepEqual([orders[code], orders[refactor], orders[build], orders[tools]],
    [5.1, 5.2, 5.3, 6.5], 'new roots bracket the native Run menu and precede VCS');
  assert.equal(roots().includes('MenubarSelectionMenu'), false);
  assert.equal(roots().includes('MenubarTerminalMenu'), false);
  assert.ok(ids(code).includes('editor.action.formatDocument'));
  assert.ok(ids(code).includes('rocketbrain.java.generateMembers'));
  assert.ok(ids(code).includes('rocketbrain.java.implementMethods'));
  assert.ok(ids(code).includes('rocketbrain.java.overrideMethods'));
  assert.ok(ids(refactor).includes('rocketbrain.java.changeSignature'));
  assert.ok(ids(refactor).includes('rocketbrain.java.encapsulateFields'));
  assert.ok(menu(refactor).some(item => item.submenu?.id === extract));
  assert.ok(ids(extract).includes('rocketbrain.java.extractMethod'));
  assert.ok(ids(build).includes('rocketbrain.java.workbench.build'));
  assert.ok(ids(tools).includes('workbench.action.terminal.new'));
  const selectedBuild = menu(build).find(item => item.command?.id === 'rocketbrain.java.workbench.build');
  await workbench.commands.executeCommand(selectedBuild.command.id);
  assert.ok(workbench.events.some(([kind, id]) => kind === 'command' && id === 'rocketbrain.java.workbench.build'));
  const selectedEncapsulate = menu(refactor).find(item => item.command?.id === 'rocketbrain.java.encapsulateFields');
  await workbench.commands.executeCommand(selectedEncapsulate.command.id);
  assert.ok(workbench.events.some(([kind, id]) => kind === 'command' && id === 'rocketbrain.java.encapsulateFields'));

  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  assert.equal(roots().includes(build), false);
  assert.equal(roots().includes('MenubarSelectionMenu'), false);
  assert.equal(roots().includes('MenubarTerminalMenu'), false);
  assert.ok(ids(code).includes('rocketbrain.sql.format'));
  assert.ok(ids(code).includes('rocketbrain.database.generateFromCodeMenu'));
  assert.equal(ids(code).includes('rocketbrain.java.generateMembers'), false);
  assert.equal(ids(code).includes('rocketbrain.java.implementMethods'), false);
  assert.equal(ids(code).includes('rocketbrain.java.overrideMethods'), false);
  assert.equal(ids(refactor).includes('rocketbrain.java.encapsulateFields'), false);
  assert.ok(ids(refactor).includes('rocketbrain.sql.refactorThis'));
  assert.ok(ids(refactor).includes('rocketbrain.sql.extractSubqueryAsCte'));
  assert.ok(ids(tools).includes('rocketbrain.desktop.dataSourcesDialog'));
  const cte = menu(refactor).find(item => item.command?.id === 'rocketbrain.sql.extractSubqueryAsCte');
  await workbench.commands.executeCommand(cte.command.id);
  assert.ok(workbench.events.some(([kind, id]) => kind === 'command' && id === 'rocketbrain.sql.extractSubqueryAsCte'));
  const sqlFormat = menu(code).find(item => item.command?.id === 'rocketbrain.sql.format');
  await workbench.commands.executeCommand(sqlFormat.command.id);
  assert.ok(workbench.events.some(([kind, id]) => kind === 'command' && id === 'rocketbrain.sql.format'));
  const dbGenerate = menu(code).find(item => item.command?.id === 'rocketbrain.database.generateFromCodeMenu');
  await workbench.commands.executeCommand(dbGenerate.command.id);
  assert.ok(workbench.events.some(([kind, id]) => kind === 'command' && id === 'rocketbrain.database.generateFromCodeMenu'));
  workbench.updateContext('rocketbrain.workspaceMode', 'intellij');
  assert.ok(roots().includes(build));
  assert.ok(ids(extract).includes('rocketbrain.java.extractMethod'));
});

test('DataGrip Copy dialog keeps the documented field order, browse shortcut, cancel, and reopen choices', async () => {
  const chosen = String.raw`C:\project\archive`;
  const picks = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    fileDialogService: { async showOpenDialog(options) {
      picks.push(options);
      return [{ fsPath: chosen }];
    } },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-dialog-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const request = { name: 'source.sql', directory: String.raw`C:\project`,
    destinations: [{ label: 'project', path: String.raw`C:\project` }] };
  assert.ok(workbench.menuRegistry.getMenuItems({ id: 'RocketbrainRefactorMenu' })
    .some(item => item.command?.id === 'rocketbrain.db.files.copyItem'));
  const first = workbench.commands.executeCommand('rocketbrain.desktop.copyProjectFileDialog', request);
  assert.equal(dialog().attributes.get('aria-label'), 'Copy');
  assert.deepEqual(descendants(dialog()).filter(element => element.className === 'rb-dialog-caption')
    .map(element => element.textContent), ['New name', 'To directory', 'Open in editor']);
  assert.ok(descendants(dialog()).some(element => element.className.includes('rb-dialog-form-single')));
  button('Cancel').click();
  assert.equal((await first).action, 'cancel');
  assert.equal(dialog(), undefined);
  const reopened = workbench.commands.executeCommand('rocketbrain.desktop.copyProjectFileDialog', request);
  const name = descendants(dialog()).find(element => element.tag === 'input' && element.type === 'text');
  const directory = descendants(dialog()).find(element => element.tag === 'select');
  const open = descendants(dialog()).find(element => element.tag === 'input' && element.type === 'checkbox');
  assert.equal(name.value, 'source.sql');
  assert.equal(directory.value, String.raw`C:\project`);
  assert.equal(open.checked, true);
  let prevented = false;
  directory.listeners.get('keydown')({ key: 'Enter', shiftKey: true,
    preventDefault() { prevented = true; }, stopPropagation() {} });
  await flush();
  assert.equal(prevented, true);
  assert.equal(picks[0].title, 'Select target directory');
  assert.equal(picks[0].canSelectFolders, true);
  assert.equal(picks[0].canSelectFiles, false);
  assert.equal(directory.value, chosen);
  name.value = 'copied.sql'; open.checked = false;
  button('Copy').click();
  const copied = await reopened;
  assert.equal(copied.action, 'copy');
  assert.equal(copied.values.newName, 'copied.sql');
  assert.equal(copied.values.directory, chosen);
  assert.equal(copied.values.openInEditor, false);
});

test('failed Main Toolbar persistence keeps the Settings draft and the current header', async () => {
  let fail = false;
  const profileStorage = new Map();
  const set = profileStorage.set.bind(profileStorage);
  profileStorage.set = (key, value) => {
    if (fail && key === 'rocketbrain.workbench.mainToolbar.v1') throw Error('storage failed');
    return set(key, value);
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { profileStorage });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const toolbar = () => workbench.header.children.filter(element => element.className === 'rb-workbench-actions')[1];
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars' });
  button('Run SQL').click(); button('Remove').click();
  fail = true; button('OK').click(); await flush();
  assert.ok(dialog(), 'failed OK keeps the dialog open');
  assert.equal(button('Apply').disabled, false);
  assert.ok(toolbar().children.some(element => element.attributes.get('aria-label') === 'Run SQL'));
  assert.equal(profileStorage.has('rocketbrain.workbench.mainToolbar.v1'), false);
  fail = false; button('Apply').click(); await flush();
  assert.equal(toolbar().children.some(element => element.attributes.get('aria-label') === 'Run SQL'), false);
  button('Cancel').click();
});

test('right-clicking the header opens Customize Toolbar at its actual location', async () => {
  const workbench = createWorkbench('intellij');
  let prevented = 0;
  workbench.header.listeners.get('contextmenu')({ clientX: 120, clientY: 30,
    preventDefault() { prevented++; }, stopPropagation() {} });
  const menu = workbench.root.querySelector('.rb-workbench-toolbar-menu');
  assert.equal(prevented, 1);
  assert.equal(menu?.attributes.get('role'), 'menu');
  assert.ok(menu.children.some(child => child.textContent === 'Add Action to Main Toolbar'));
  menu.children.find(child => child.textContent === 'Customize Toolbar…').click(); await flush();
  assert.equal(workbench.root.querySelector('.rb-workbench-toolbar-menu'), undefined);
  const dialog = workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  assert.ok(dialog);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  assert.ok(descendants(dialog).some(element => element.className === 'rb-settings-toolbar-list'));
});

test('header Add Action submenu installs an available action and restores it in each mode', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  const openMenu = () => {
    workbench.header.listeners.get('contextmenu')({ clientX: 120, clientY: 30,
      preventDefault() {}, stopPropagation() {} });
    return workbench.root.querySelector('.rb-workbench-toolbar-menu');
  };
  const toolbarLabels = index => workbench.header.children
    .filter(child => child.className === 'rb-workbench-actions')[index].children
    .map(child => child.attributes.get('aria-label') || child.textContent);
  let menu = openMenu();
  let add = menu.children.find(child => child.textContent === 'Add Action to Main Toolbar');
  add.listeners.get('pointerenter')();
  let choices = menu.children.find(child => child.attributes.get('aria-label') === 'Add Action to Main Toolbar');
  assert.equal(add.attributes.get('aria-expanded'), 'true');
  assert.ok(choices.children.some(child => child.textContent === 'Build'));
  assert.equal(choices.children.some(child => child.textContent === 'Run Java'), false,
    'already pinned actions do not appear again');
  choices.children.find(child => child.textContent === 'Build').click(); await flush();
  assert.equal(workbench.root.querySelector('.rb-workbench-toolbar-menu'), undefined);
  assert.ok(toolbarLabels(0).includes('Build'));
  assert.ok(JSON.parse(profileStorage.get('rocketbrain.workbench.mainToolbar.v1')).java.includes('Build'));
  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.ok(toolbarLabels(0).includes('Build'), 'the added button survives reopening');
  menu = openMenu(); add = menu.children.find(child => child.textContent === 'Add Action to Main Toolbar');
  add.click(); choices = menu.children.find(child => child.attributes.get('aria-label') === 'Add Action to Main Toolbar');
  assert.equal(choices.children.some(child => child.textContent === 'Build'), false,
    'the saved action cannot be duplicated');
  workbench.button('Database Mode').click(); await flush();
  menu = openMenu(); add = menu.children.find(child => child.textContent === 'Add Action to Main Toolbar');
  add.click(); choices = menu.children.find(child => child.attributes.get('aria-label') === 'Add Action to Main Toolbar');
  choices.children.find(child => child.textContent === 'Open SQL Console').click(); await flush();
  assert.ok(toolbarLabels(1).includes('Open SQL Console'));
  workbench = createWorkbench('datagrip', false, 1, [], { profileStorage });
  assert.ok(toolbarLabels(1).includes('Open SQL Console'));
  assert.ok(toolbarLabels(0).includes('Build'), 'database customization does not replace Java actions');
});

test('header Add Action retains its choice when toolbar storage rejects the write', () => {
  const profileStorage = new Map();
  const errors = [];
  const workbench = createWorkbench('intellij', false, 1, [], {
    profileStorage, onNotificationError: error => errors.push(error),
  });
  const originalSet = profileStorage.set.bind(profileStorage);
  profileStorage.set = (key, value) => {
    if (key === 'rocketbrain.workbench.mainToolbar.v1') throw new Error('storage unavailable');
    return originalSet(key, value);
  };
  workbench.header.listeners.get('contextmenu')({ clientX: 120, clientY: 30,
    preventDefault() {}, stopPropagation() {} });
  const menu = workbench.root.querySelector('.rb-workbench-toolbar-menu');
  menu.children.find(child => child.textContent === 'Add Action to Main Toolbar').click();
  const choices = menu.children.find(child => child.attributes.get('aria-label') === 'Add Action to Main Toolbar');
  choices.children.find(child => child.textContent === 'Build').click();
  assert.equal(workbench.root.querySelector('.rb-workbench-toolbar-menu'), menu,
    'the menu stays available for another attempt');
  assert.equal(profileStorage.has('rocketbrain.workbench.mainToolbar.v1'), false);
  assert.equal(errors.length, 1);
  assert.equal(workbench.header.children.filter(child => child.className === 'rb-workbench-actions')[0].children
    .some(child => child.attributes.get('aria-label') === 'Build'), false);
});

test('Keymap stages edits, checks conflicts, applies through persistent bindings, and survives reopening', async () => {
  const rows = [
    { command: 'rocketbrain.desktop.settingsDialog', isDefault: true, when: undefined,
      resolvedKeybinding: { getUserSettingsLabel: () => 'ctrl+alt+s' } },
    { command: 'rocketbrain.desktop.focusProjectToolWindow', isDefault: true, when: undefined,
      resolvedKeybinding: { getUserSettingsLabel: () => 'alt+1' } },
  ];
  const writes = [];
  const keybindingService = {
    getKeybindings: () => rows, customKeybindingsCount: () => rows.filter(item => !item.isDefault).length,
    resolveUserBinding: value => /^(ctrl|alt)(\+(ctrl|alt|shift))?\+[a-z0-9]$/.test(value)
      ? [{ getUserSettingsLabel: () => value }] : [],
  };
  const keybindingEditingService = {
    async addKeybinding(item, key) {
      writes.push(['add', item.command, key]);
      rows.push({ command: item.command, isDefault: false, when: item.when,
        resolvedKeybinding: { getUserSettingsLabel: () => key } });
    },
    async editKeybinding(item, key) { writes.push(['edit', item.command, key]); item.resolvedKeybinding = { getUserSettingsLabel: () => key }; },
    async removeKeybinding(item) { writes.push(['remove', item.command]); rows.splice(rows.indexOf(item), 1); },
    async resetKeybinding(item) { writes.push(['reset', item.command]); rows.splice(rows.indexOf(item), 1); },
  };
  const settings = { keybindingService, keybindingEditingService };
  let workbench = createWorkbench('intellij', false, 1, [], settings);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const capture = (command, key, modifiers) => {
    const input = field(`Shortcut for ${command}`);
    input.listeners.get('keydown')({ key, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false,
      preventDefault() {}, stopPropagation() {}, ...modifiers });
  };
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
  const filter = field('Search actions and shortcuts'); filter.value = 'settingsDialog'; filter.listeners.get('input')();
  assert.ok(field('Add Shortcut: rocketbrain.desktop.settingsDialog'));
  assert.ok(descendants(dialog()).some(element => element.className === 'rb-settings-keymap-action' &&
    element.attributes.get('title') === 'rocketbrain.desktop.settingsDialog'), 'menu actions show their registered labels');
  field('Add Shortcut: rocketbrain.desktop.settingsDialog').click();
  capture('rocketbrain.desktop.settingsDialog', 'b', { ctrlKey: true });
  assert.equal(field('Shortcut for rocketbrain.desktop.settingsDialog').value, 'ctrl+b');
  button('Cancel').click();
  assert.deepEqual(writes, []);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
  field('Add Shortcut: rocketbrain.desktop.settingsDialog').click();
  capture('rocketbrain.desktop.settingsDialog', 'b', { ctrlKey: true });
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [['add', 'rocketbrain.desktop.settingsDialog', 'ctrl+b']]);
  assert.ok(dialog(), 'Apply keeps Settings open');
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('Windows (custom shortcuts)')));
  button('Cancel').click();

  workbench = createWorkbench('intellij', false, 1, [], settings);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
  const search = field('Search actions and shortcuts'); search.value = 'focusProjectToolWindow'; search.listeners.get('input')();
  field('Add Shortcut: rocketbrain.desktop.focusProjectToolWindow').click();
  capture('rocketbrain.desktop.focusProjectToolWindow', 'b', { ctrlKey: true });
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('Also bound to: rocketbrain.desktop.settingsDialog')));
  button('OK').click(); await flush();
  assert.ok(dialog(), 'an unreviewed collision does not close Settings');
  assert.match(String(descendants(dialog()).find(element => element.attributes.get('role') === 'status')?.textContent), /Review the shortcut conflict/);
  field('Keep conflicting shortcut for rocketbrain.desktop.focusProjectToolWindow').checked = true;
  field('Keep conflicting shortcut for rocketbrain.desktop.focusProjectToolWindow').listeners.get('change')();
  button('OK').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.deepEqual(writes.at(-1), ['add', 'rocketbrain.desktop.focusProjectToolWindow', 'ctrl+b']);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
  const settingsFilter = field('Search actions and shortcuts'); settingsFilter.value = 'settingsDialog';
  settingsFilter.listeners.get('input')();
  field('Reset Shortcut: rocketbrain.desktop.settingsDialog').click();
  assert.ok(descendants(dialog()).some(element => element.textContent === 'Pending reset'));
  field('Undo Shortcut Change: rocketbrain.desktop.settingsDialog').click();
  assert.equal(button('Apply').disabled, true);
  field('Reset Shortcut: rocketbrain.desktop.settingsDialog').click();
  button('Apply').click(); await flush();
  assert.deepEqual(writes.at(-1), ['reset', 'rocketbrain.desktop.settingsDialog']);
  field('Change Shortcut: rocketbrain.desktop.settingsDialog').click();
  capture('rocketbrain.desktop.settingsDialog', 'd', { ctrlKey: true });
  button('OK').click(); await flush();
  assert.deepEqual(writes.at(-1), ['edit', 'rocketbrain.desktop.settingsDialog', 'ctrl+d']);
  assert.equal(dialog(), undefined);
});

test('IDEA and DataGrip Keymap tree handles physical NumPad expand/collapse, selection, Enter edit, and Cancel', async () => {
  for (const mode of ['intellij', 'datagrip']) {
    const writes = [];
    const item = { command: 'rocketbrain.desktop.settingsDialog', isDefault: true, when: undefined,
      resolvedKeybinding: { getUserSettingsLabel: () => 'ctrl+alt+s' } };
    const workbench = createWorkbench(mode, false, 1, [], {
      keybindingService: { getKeybindings: () => [item], customKeybindingsCount: () => 0,
        resolveUserBinding: () => [] },
      keybindingEditingService: { async addKeybinding(...args) { writes.push(['add', ...args]); },
        async editKeybinding(...args) { writes.push(['edit', ...args]); },
        async removeKeybinding(...args) { writes.push(['remove', ...args]); },
        async resetKeybinding(...args) { writes.push(['reset', ...args]); } },
    });
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
    const find = predicate => descendants(dialog()).find(predicate);
    const field = label => find(element => element.attributes.get('aria-label') === label);
    const button = label => find(element => element.tag === 'button' && element.textContent === label);
    const tree = () => field('Keymap actions');
    const nodes = () => descendants(tree()).filter(element => element.attributes.get('role') === 'treeitem');
    const keydown = (element, key, code, modifiers = {}) => {
      let prevented = false;
      element.listeners.get('keydown')({ target: element, key, code, ctrlKey: false, altKey: false,
        shiftKey: false, metaKey: false, preventDefault() { prevented = true; }, stopPropagation() {}, ...modifiers });
      return prevented;
    };

    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
    assert.equal(tree().attributes.get('role'), 'tree', mode);
    assert.equal(button('Expand All').parentElement.attributes.get('role'), 'toolbar', mode);
    const search = field('Search actions and shortcuts'); search.value = 'settingsDialog';
    search.listeners.get('input')();
    assert.equal(nodes().length, 2, mode);
    let category = nodes()[0], action = nodes()[1];
    assert.equal(category.attributes.get('aria-expanded'), 'true', mode);
    assert.equal(category.attributes.get('aria-selected'), 'true', mode);

    assert.equal(keydown(category, '-', 'NumpadSubtract', { ctrlKey: true }), true, mode);
    category = nodes()[0];
    assert.equal(nodes().length, 1, mode);
    assert.equal(category.attributes.get('aria-expanded'), 'false', mode);
    assert.equal(workbench.activeElement, category, mode);
    assert.equal(keydown(category, '-', 'Minus', { ctrlKey: true }), false, mode);
    assert.equal(category.attributes.get('aria-expanded'), 'false', mode);
    assert.equal(keydown(category, '+', 'NumpadAdd', { ctrlKey: true }), true, mode);
    category = nodes()[0]; action = nodes()[1];
    assert.equal(category.attributes.get('aria-expanded'), 'true', mode);
    assert.equal(keydown(category, 'ArrowDown', 'ArrowDown'), true, mode);
    assert.equal(workbench.activeElement, action, mode);
    assert.equal(action.attributes.get('aria-selected'), 'true', mode);
    assert.equal(button('Edit Shortcut').disabled, false, mode);
    assert.equal(keydown(action, '-', 'NumpadSubtract', { ctrlKey: true }), true, mode);
    assert.equal(nodes().length, 1, mode);
    assert.equal(workbench.activeElement, nodes()[0], mode);
    button('Expand All').click();
    assert.equal(nodes().length, 2, mode);
    category = nodes()[0]; action = nodes()[1];
    assert.equal(keydown(category, 'ArrowDown', 'ArrowDown'), true, mode);
    assert.equal(keydown(action, 'Enter', 'Enter'), true, mode);
    assert.equal(workbench.activeElement, field('Shortcut for rocketbrain.desktop.settingsDialog'), mode);
    assert.equal(button('Apply').disabled, false, mode);
    button('Cancel').click();
    assert.equal(dialog(), undefined, mode);
    assert.deepEqual(writes, [], mode);

    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
    const reopened = field('Search actions and shortcuts'); reopened.value = 'settingsDialog';
    reopened.listeners.get('input')();
    assert.equal(nodes().length, 2, mode);
    button('Collapse All').click();
    assert.equal(nodes().length, 1, mode);
    button('Expand All').click();
    assert.equal(nodes().length, 2, mode);
    nodes()[1].click();
    button('Edit Shortcut').click();
    assert.ok(field('Shortcut for rocketbrain.desktop.settingsDialog'), mode);
    button('Cancel').click();
  }
});

test('DataGrip Quick Lists settings create and rearrange actions, apply, cancel, and delete', async () => {
  const setting = 'rocketbrain.workbench.quickLists';
  const stored = new Map([[setting, []]]);
  const writes = [];
  const configurationService = {
    keys: () => ({ default: [] }), inspect: () => ({}),
    getValue: key => stored.get(key),
    async updateValue(key, value, target) { writes.push([key, value, target]); stored.set(key, value); },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'quick-lists' });
  assert.ok(descendants(dialog()).some(element => element.textContent === 'Appearance & Behavior › Quick Lists'));
  button('Add Quick List').click();
  field('Display name').value = 'Database Tasks'; field('Display name').listeners.get('input')();
  field('Description').value = 'Query review'; field('Description').listeners.get('input')();
  field('Description').listeners.get('change')();
  button('Add Actions…').click();
  const chooser = () => workbench.root.querySelector('.rb-settings-backdrop')?.querySelector('.rb-quick-list-action-backdrop');
  assert.equal(chooser()?.children[0].attributes.get('aria-label'), 'Add Actions to Quick List');
  const chooserField = label => descendants(chooser()).find(element => element.attributes.get('aria-label') === label);
  const chooserButton = label => descendants(chooser()).find(element => element.tag === 'button' && element.textContent === label);
  chooserField('Search actions').value = 'workbench.action.files.openFolder';
  chooserField('Search actions').listeners.get('input')();
  chooserField('Select workbench.action.files.openFolder').click();
  chooserButton('Add').click();
  assert.equal(chooser(), undefined);
  button('Add Separator').click();
  const actionRows = () => descendants(dialog()).find(element => element.attributes.get('aria-label') === 'Quick List actions').children
    .filter(element => element.tag === 'button');
  assert.equal(actionRows().length, 2);
  actionRows()[1].click(); button('Move Up').click();
  assert.match(actionRows()[0].textContent, /Separator/);
  button('Apply').click(); await flush();
  assert.equal(dialog() !== undefined, true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0][0], setting);
  assert.equal(stored.get(setting)[0].name, 'Database Tasks');
  assert.equal(stored.get(setting)[0].description, 'Query review');
  assert.deepEqual(JSON.parse(JSON.stringify(stored.get(setting)[0].items)),
    [{ separator: true }, { command: 'workbench.action.files.openFolder' }]);
  const commandId = `rocketbrain.quickList.open.${stored.get(setting)[0].id}`;
  assert.ok(workbench.commandRegistry.getCommands().has(commandId));

  field('Display name').value = 'Unsaved'; field('Display name').listeners.get('input')();
  button('Cancel').click();
  assert.equal(stored.get(setting)[0].name, 'Database Tasks');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'quick-lists' });
  assert.equal(field('Display name').value, 'Database Tasks');
  button('Remove Quick List').click(); button('Apply').click(); await flush();
  assert.equal(stored.get(setting).length, 0);
  assert.equal(workbench.commandRegistry.getCommands().has(commandId), false);
  button('Cancel').click();
});

test('DataGrip Quick List has a Keymap action and invokes numbered actions from its popup', async () => {
  const setting = 'rocketbrain.workbench.quickLists';
  const list = { id: 'ql-sample-001', name: 'Launch Tools', description: '', items: [
    { command: 'workbench.action.files.openFolder' }, { separator: true }, { command: 'rocketbrain.desktop.focusProjectToolWindow' },
  ] };
  const keybindings = [];
  const saved = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    configurationService: { keys: () => ({ default: [] }), inspect: () => ({}), getValue: key => key === setting ? [list] : undefined,
      async updateValue() {} },
    keybindingService: { getKeybindings: () => keybindings, customKeybindingsCount: () => keybindings.length,
      resolveUserBinding: value => [{ getUserSettingsLabel: () => value }] },
    keybindingEditingService: { async addKeybinding(item, key) {
      saved.push([item.command, key]); keybindings.push({ command: item.command, isDefault: false,
        resolvedKeybinding: { getUserSettingsLabel: () => key } });
    } },
  });
  const commandId = 'rocketbrain.quickList.open.ql-sample-001';
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
  const search = field('Search actions and shortcuts'); search.value = 'Launch Tools'; search.listeners.get('input')();
  assert.ok(field(`Add Shortcut: ${commandId}`));
  field(`Add Shortcut: ${commandId}`).click();
  const shortcut = field(`Shortcut for ${commandId}`);
  shortcut.listeners.get('keydown')({ key: 'q', ctrlKey: true, shiftKey: true, altKey: false, metaKey: false,
    preventDefault() {}, stopPropagation() {} });
  button('Apply').click(); await flush();
  assert.deepEqual(saved, [[commandId, 'ctrl+shift+q']]);
  button('Cancel').click();

  await workbench.commands.executeCommand(commandId);
  const popup = () => workbench.root.querySelector('.rb-quick-list-backdrop');
  assert.equal(popup()?.children[0].attributes.get('role'), 'menu');
  assert.equal(descendants(popup()).filter(element => element.attributes.get('role') === 'menuitem').length, 2);
  popup().listeners.get('keydown')({ key: '1', preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.equal(popup(), undefined);
  assert.ok(workbench.events.some(event => event[0] === 'command' && event[1] === 'rocketbrain.desktop.focusProjectToolWindow'));
  await workbench.commands.executeCommand(commandId);
  popup().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(popup(), undefined);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'quick-lists' });
  button('Remove Quick List').click(); button('Apply').click(); await flush();
  const status = descendants(dialog()).find(element => element.attributes.get('role') === 'status');
  assert.match(status.textContent, /Remove the deleted Quick List shortcut in Keymap/);
  assert.ok(workbench.commandRegistry.getCommands().has(commandId));
  button('Cancel').click();
});

test('JetBrains Keymap import previews selections, blocks collisions, and rolls back failed native writes', async () => {
  const when = { serialize: () => 'editorTextFocus' };
  const binding = (command, key, isDefault = true) => ({ command, isDefault, when,
    resolvedKeybinding: { getUserSettingsLabel: () => key } });
  const rows = [binding('rocketbrain.goToDeclarationOrUsages', 'ctrl+b'),
    binding('rocketbrain.recentFiles', 'ctrl+e'), binding('other.action', 'ctrl+f')];
  const writes = [], cancelled = [];
  let fail = true;
  const settings = {
    keybindingService: {
      getKeybindings: () => rows, customKeybindingsCount: () => rows.filter(row => !row.isDefault).length,
      resolveUserBinding: key => [{ getUserSettingsLabel: () => key }],
    },
    keybindingEditingService: {
      async addKeybinding(item, key) {
        writes.push(['add', item.command, key]);
        if (fail && key === 'ctrl+alt+e') throw Error('simulated save failure');
        rows.push(binding(item.command, key, false));
      },
      async removeKeybinding(item) {
        writes.push(['remove', item.command, item.resolvedKeybinding.getUserSettingsLabel()]);
        const index = rows.findIndex(row => !row.isDefault && row.command === item.command &&
          row.resolvedKeybinding.getUserSettingsLabel() === item.resolvedKeybinding.getUserSettingsLabel());
        if (index >= 0) rows.splice(index, 1);
      },
    },
    externalCommands: {
      'rocketbrain.desktop.jetbrainsKeymap.sources': () => [{ id: 'idea', label: 'IntelliJ IDEA 2026.3', older: false }],
      'rocketbrain.desktop.jetbrainsKeymap.previewProfile': () => ({ token: 'review-keymap', source: 'IntelliJ IDEA',
        name: 'Custom', skipped: 10, entries: [
          { id: 'declaration', actionId: 'GotoDeclaration', command: 'rocketbrain.goToDeclarationOrUsages',
            defaultKey: 'ctrl+b', key: 'ctrl+shift+b', label: 'Go to Declaration or Usages' },
          { id: 'recent', actionId: 'RecentFiles', command: 'rocketbrain.recentFiles',
            defaultKey: 'ctrl+e', key: 'ctrl+alt+e', label: 'Recent Files' },
          { id: 'collision', actionId: 'RecentFiles', command: 'rocketbrain.recentFiles',
            defaultKey: 'ctrl+e', key: 'ctrl+f', label: 'Recent Files' },
        ] }),
      'rocketbrain.desktop.jetbrainsKeymap.validate': () => true,
      'rocketbrain.desktop.jetbrainsKeymap.cancel': token => cancelled.push(token),
    },
  };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
  button('Import JetBrains Keymap…').click(); await flush();
  button('IntelliJ IDEA 2026.3').click(); await flush();
  assert.equal(button('☐ Recent Files: ctrl+f · Also bound to other.action.').disabled, true);
  button('☐ Go to Declaration or Usages: ctrl+shift+b').click();
  button('Cancel Keymap Preview').click(); await flush();
  assert.deepEqual(writes, []);
  assert.deepEqual(cancelled, ['review-keymap']);

  button('IntelliJ IDEA 2026.3').click(); await flush();
  button('☐ Go to Declaration or Usages: ctrl+shift+b').click();
  button('☐ Recent Files: ctrl+alt+e').click();
  button('Import Selected Shortcuts').click(); await flush();
  assert.deepEqual(rows.filter(row => !row.isDefault), []);
  assert.deepEqual(writes, [
    ['add', 'rocketbrain.goToDeclarationOrUsages', 'ctrl+shift+b'],
    ['add', 'rocketbrain.recentFiles', 'ctrl+alt+e'],
    ['remove', 'rocketbrain.recentFiles', 'ctrl+alt+e'],
    ['remove', 'rocketbrain.goToDeclarationOrUsages', 'ctrl+shift+b'],
  ]);
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('attempted shortcuts were restored')));
  button('☑ Recent Files: ctrl+alt+e').click();
  fail = false;
  button('Import Selected Shortcuts').click(); await flush();
  assert.deepEqual(rows.filter(row => !row.isDefault).map(row => row.command), ['rocketbrain.goToDeclarationOrUsages']);
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('1 selected shortcuts imported')));
  button('Cancel').click();
});

test('JetBrains Keymap import never removes an older custom key for the same command and context', async () => {
  const when = { serialize: () => 'editorTextFocus' };
  const entry = { id: 'declaration', actionId: 'GotoDeclaration', command: 'rocketbrain.goToDeclarationOrUsages',
    defaultKey: 'ctrl+b', key: 'ctrl+shift+b', label: 'Go to Declaration or Usages' };
  const defaultRow = { command: entry.command, isDefault: true, when,
    resolvedKeybinding: { getUserSettingsLabel: () => 'ctrl+b' } };
  const older = { command: entry.command, isDefault: false, when,
    resolvedKeybinding: { getUserSettingsLabel: () => 'ctrl+alt+b' } };
  const rows = [defaultRow, older], writes = [];
  const workbench = createWorkbench('intellij', false, 1, [], {
    keybindingService: { getKeybindings: () => rows, customKeybindingsCount: () => rows.length - 1,
      resolveUserBinding: key => [{ getUserSettingsLabel: () => key }] },
    keybindingEditingService: {
      async addKeybinding() { writes.push('add'); },
      async removeKeybinding() { writes.push('remove'); },
    },
    externalCommands: {
      'rocketbrain.desktop.jetbrainsKeymap.sources': () => [{ id: 'idea', label: 'IntelliJ IDEA 2026.3', older: false }],
      'rocketbrain.desktop.jetbrainsKeymap.previewProfile': () => ({ token: 'review-older', source: 'IntelliJ IDEA',
        name: 'Custom', skipped: 0, entries: [entry] }),
      'rocketbrain.desktop.jetbrainsKeymap.cancel': () => true,
      'rocketbrain.desktop.jetbrainsKeymap.validate': () => true,
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'keymap' });
  button('Import JetBrains Keymap…').click(); await flush();
  button('IntelliJ IDEA 2026.3').click(); await flush();
  assert.equal(button('☐ Go to Declaration or Usages: ctrl+shift+b · This action already has a custom shortcut. Change it manually in Keymap.').disabled, true);
  assert.deepEqual(writes, []);
  rows.pop();
  button('IntelliJ IDEA 2026.3').click(); await flush();
  button('☐ Go to Declaration or Usages: ctrl+shift+b').click();
  rows.push(older);
  button('Import Selected Shortcuts').click(); await flush();
  assert.deepEqual(writes, []);
  assert.equal(rows.at(-1), older);
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('already has a custom shortcut')));
});

test('Database Data Editor and Viewer stages page, placement, history and new-grid defaults', async () => {
  const keys = ['rocketbrain.database.dataEditor.pageSize',
    'rocketbrain.database.dataEditor.inEditorPagingByDefault',
    'rocketbrain.database.dataEditor.paginationPosition',
    'rocketbrain.database.dataEditor.filterHistorySize',
    'rocketbrain.database.dataEditor.localFilterByDefault',
    'rocketbrain.database.dataEditor.sortViaOrderBy'];
  const defaults = [200, false, 'gridBottom', 20, false, true];
  const values = new Map(keys.map((key, index) => [key, defaults[index]]));
  const writes = [];
  const configurationService = {
    keys: () => ({ default: keys }),
    inspect: key => ({ defaultValue: defaults[keys.indexOf(key)], userValue: values.get(key) }),
    async updateValue(key, next, target) { writes.push([key, next, target]); values.set(key, next); },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'data-editor-viewer' });
  assert.equal(field('Page size').value, '200');
  assert.equal(field('Enable paging in in-editor results by default').checked, false);
  field('Page size').value = '50'; field('Page size').listeners.get('change')();
  field('Enable paging in in-editor results by default').checked = true;
  field('Enable paging in in-editor results by default').listeners.get('change')();
  field('Position of the grid pagination control').value = 'toolbar';
  field('Position of the grid pagination control').listeners.get('change')();
  field('Filter history size').value = '2'; field('Filter history size').listeners.get('input')();
  field('Enable local filter by default').checked = true;
  field('Enable local filter by default').listeners.get('change')();
  field('Sort via ORDER BY').checked = false; field('Sort via ORDER BY').listeners.get('change')();
  button('Cancel').click(); assert.deepEqual(writes, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'data-editor-viewer' });
  field('Filter history size').value = '1.5'; field('Filter history size').listeners.get('input')();
  button('Apply').click(); await flush(); assert.deepEqual(writes, []);
  field('Page size').value = '50'; field('Page size').listeners.get('change')();
  field('Enable paging in in-editor results by default').checked = true;
  field('Enable paging in in-editor results by default').listeners.get('change')();
  field('Position of the grid pagination control').value = 'toolbar';
  field('Position of the grid pagination control').listeners.get('change')();
  field('Filter history size').value = '2'; field('Filter history size').listeners.get('input')();
  field('Enable local filter by default').checked = true;
  field('Enable local filter by default').listeners.get('change')();
  field('Sort via ORDER BY').checked = false; field('Sort via ORDER BY').listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [
    ['rocketbrain.database.dataEditor.filterHistorySize', 2, 2],
    ['rocketbrain.database.dataEditor.pageSize', 50, 2],
    ['rocketbrain.database.dataEditor.inEditorPagingByDefault', true, 2],
    ['rocketbrain.database.dataEditor.paginationPosition', 'toolbar', 2],
    ['rocketbrain.database.dataEditor.localFilterByDefault', true, 2],
    ['rocketbrain.database.dataEditor.sortViaOrderBy', false, 2]
  ]);
  assert.equal(field('Page size').value, '50');
  assert.equal(field('Enable paging in in-editor results by default').checked, true);
  assert.equal(field('Position of the grid pagination control').value, 'toolbar');
  assert.equal(field('Filter history size').value, '2');
  assert.equal(field('Enable local filter by default').checked, true);
  assert.equal(field('Sort via ORDER BY').checked, false);
  button('OK').click(); await flush(); assert.equal(dialog(), undefined);
});

test('DataGrip quick actions Settings stages visibility and toolbar customization with Apply and Cancel', async () => {
  const keys = [
    'rocketbrain.database.dataEditor.showQuickActionsPopupToolbar',
    'rocketbrain.database.dataEditor.customizeQuickActionsPopupToolbar',
    'rocketbrain.database.dataEditor.quickActionRelatedRows',
    'rocketbrain.database.dataEditor.quickActionOpenUrl',
    'rocketbrain.database.dataEditor.quickActionOpenFile'
  ];
  const writes = [], values = new Map(keys.map(key => [key, true]));
  const configurationService = {
    keys: () => ({ default: keys }),
    inspect: key => ({ defaultValue: true, userValue: values.get(key) }),
    async updateValue(key, next, target) { writes.push([key, next, target]); values.set(key, next); }
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'data-editor-viewer' });
  field('Show quick actions popup toolbar for grid cells').checked = false;
  field('Show quick actions popup toolbar for grid cells').listeners.get('change')();
  button('Cancel').click();
  assert.deepEqual(writes, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'data-editor-viewer' });
  assert.equal(field('Show quick actions popup toolbar for grid cells').checked, true);
  field('Enable customization of the quick actions popup toolbar').checked = false;
  field('Enable customization of the quick actions popup toolbar').listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [[keys[1], false, 2]]);
  button('OK').click(); await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'quick-actions-popup-toolbar' });
  assert.ok(descendants(dialog()).some(element => element.attributes.get('aria-label') ===
    'Appearance & Behavior > Menus and Toolbars > Quick Actions Popup Toolbar'));
  field('Open File URI').checked = false;
  field('Open File URI').listeners.get('change')();
  button('Cancel').click();
  assert.deepEqual(writes, [[keys[1], false, 2]]);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'quick-actions-popup-toolbar' });
  assert.equal(field('Open File URI').checked, true);
  field('Open File URI').checked = false;
  field('Open File URI').listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [[keys[1], false, 2], [keys[4], false, 2]]);
});

test('DataGrip Output and Results stages output timestamps at the nested Settings route', async () => {
  const key = 'rocketbrain.database.showTimestampForQueryOutput', writes = [];
  let value = false;
  const configurationService = {
    keys: () => ({ default: [key] }),
    inspect: () => ({ defaultValue: false, userValue: value }),
    async updateValue(changed, next, target) { writes.push([changed, next, target]); value = next; },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const field = () => find(element => element.attributes.get('aria-label') === 'Show timestamp for query output');
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.ok(find(element => element.attributes.get('aria-label') ===
    'Database > Query Execution > Output and Results'));
  assert.equal(field().checked, false);
  field().checked = true; field().listeners.get('change')();
  button('Cancel').click();
  assert.deepEqual(writes, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.equal(field().checked, false);
  field().checked = true; field().listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [[key, true, 2]]);
  button('OK').click(); await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.equal(field().checked, true, 'the stored user setting is read again');
  button('Cancel').click();
});

test('DataGrip Output and Results stages internal Services session visibility', async () => {
  const key = 'rocketbrain.database.showInternalSessionsInServices', writes = [];
  let value = false;
  const configurationService = {
    keys: () => ({ default: [key] }),
    inspect: () => ({ defaultValue: false, userValue: value }),
    async updateValue(changed, next, target) { writes.push([changed, next, target]); value = next; },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const field = () => find(element => element.attributes.get('aria-label') ===
    'Show internal sessions in Services tool window');
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.ok(find(element => element.attributes.get('aria-label') ===
    'Database > Query Execution > Output and Results'));
  assert.equal(field().checked, false);
  field().checked = true; field().listeners.get('change')();
  button('Cancel').click();
  assert.deepEqual(writes, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  field().checked = true; field().listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [[key, true, 2]]);
  button('OK').click(); await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.equal(field().checked, true);
  button('Cancel').click();
});

test('DataGrip Output auto-open choice applies and reopens while Cancel keeps the stored policy', async () => {
  const key = 'rocketbrain.database.openToolWindowAfterQueryExecution', writes = [];
  let value = 'allOutput';
  const configurationService = {
    keys: () => ({ default: [key] }),
    inspect: () => ({ defaultValue: 'allOutput', userValue: value }),
    async updateValue(changed, next, target) { writes.push([changed, next, target]); value = next; },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const field = () => find(element => element.attributes.get('aria-label') === 'Open tool window after query execution');
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.deepEqual(field().children.map(option => option.textContent), [
    'All output', 'Query output, errors, and result sets', 'Errors and result sets', 'Result sets', 'Never'
  ]);
  field().value = 'never'; field().listeners.get('change')();
  button('Cancel').click();
  assert.deepEqual(writes, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.equal(field().value, 'allOutput');
  field().value = 'resultSets'; field().listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [[key, 'resultSets', 2]]);
  button('OK').click(); await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.equal(field().value, 'resultSets');
  button('Cancel').click();
});

test('DataGrip selected-file Output policy cancels, applies, and survives a fresh workbench', async () => {
  const key = 'rocketbrain.database.activateOutputOnlyForSelectedFile', writes = [];
  let value = true;
  const configurationService = {
    keys: () => ({ default: [key] }),
    inspect: () => ({ defaultValue: true, userValue: value }),
    async updateValue(changed, next, target) { writes.push([changed, next, target]); value = next; },
  };
  const open = async workbench => {
    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
    const dialog = workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const items = descendants(dialog);
    return {
      field: items.find(element => element.attributes.get('aria-label') ===
        'Activate the output pane only for the selected file'),
      button: label => items.find(element => element.tag === 'button' && element.textContent === label),
    };
  };
  const first = createWorkbench('datagrip', false, 1, [], { configurationService });
  let form = await open(first);
  assert.equal(form.field.checked, true);
  form.field.checked = false; form.field.listeners.get('change')();
  form.button('Cancel').click();
  assert.deepEqual(writes, []);
  form = await open(first);
  assert.equal(form.field.checked, true);
  form.field.checked = false; form.field.listeners.get('change')();
  form.button('Apply').click(); await flush();
  assert.deepEqual(writes, [[key, false, 2]]);
  form.button('OK').click(); await flush();
  const restarted = createWorkbench('datagrip', false, 1, [], { configurationService });
  form = await open(restarted);
  assert.equal(form.field.checked, false);
  form.button('Cancel').click();
});

test('DataGrip Show results in moves the live result view between Services and Database Output', async () => {
  const key = 'rocketbrain.database.showResultsIn', writes = [];
  let value = 'databaseOutput';
  let changed;
  const configurationService = {
    keys: () => ({ default: [key] }),
    getValue: requested => requested === key ? value : undefined,
    inspect: () => ({ defaultValue: 'databaseOutput', userValue: value }),
    onDidChangeConfiguration(listener) { changed = listener; return { dispose() {} }; },
    async updateValue(changed, next, target) { writes.push([changed, next, target]); value = next; },
  };
  const output = 'workbench.view.extension.rocketbrain-query-panel';
  const services = 'workbench.view.extension.rocketbrain-db-services-panel';
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const open = async workbench => {
    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
    const dialog = workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
    const elements = descendants(dialog);
    return {
      field: elements.find(element => element.attributes.get('aria-label') === 'Show results in'),
      button: label => elements.find(element => element.tag === 'button' && element.textContent === label),
    };
  };
  const first = createWorkbench('datagrip', false, 1, [], { configurationService });
  await flush();
  assert.equal(first.viewContainers.get('rocketbrain.results'), output);
  let form = await open(first);
  assert.deepEqual(form.field.children.map(option => option.value), ['editor', 'services', 'databaseOutput']);
  assert.equal(form.field.children[0].disabled, false, 'the Editor location is selectable when the extension is active');
  assert.equal(form.field.value, 'databaseOutput');
  form.field.value = 'services'; form.field.listeners.get('change')();
  form.button('Cancel').click();
  assert.deepEqual(writes, []);
  assert.equal(first.viewContainers.get('rocketbrain.results'), output);
  form = await open(first);
  form.field.value = 'services'; form.field.listeners.get('change')();
  form.button('Apply').click(); await flush();
  assert.deepEqual(writes, [[key, 'services', 2]]);
  assert.equal(first.viewContainers.get('rocketbrain.results'), services);
  assert.ok(first.moveCalls.some(call => call[0] === 'view-container' && call[1] === 'rocketbrain.results' && call[2] === services));
  await first.openView('rocketbrain.results');
  assert.equal(first.visible.get(1), services, 'reopening the result tabs reveals Services');
  assert.equal(await first.commands.executeCommand('rocketbrain.desktop.placeQueryResults', 'editor'), true);
  assert.equal(first.viewContainers.get('rocketbrain.results'), output,
    'Editor leaves the Database Output log accessible in its tool window');
  form.button('OK').click(); await flush();

  const restarted = createWorkbench('datagrip', false, 1, [], { configurationService });
  await flush();
  assert.equal(restarted.viewContainers.get('rocketbrain.results'), services,
    'startup reads the saved setting and moves the registered result view');
  restarted.button('Database Output').click(); await flush();
  assert.equal(restarted.visible.get(1), services);
  assert.equal(restarted.visible.get(1) === output, false,
    'the Database Output tool button does not open an empty output container');
  form = await open(restarted);
  assert.equal(form.field.value, 'services');
  form.field.value = 'databaseOutput'; form.field.listeners.get('change')();
  form.button('Apply').click(); await flush();
  assert.equal(restarted.viewContainers.get('rocketbrain.results'), output);
  await restarted.openView('rocketbrain.results');
  assert.equal(restarted.visible.get(1), output, 'reopening the result tabs reveals Database Output');
  assert.deepEqual(writes.at(-1), [key, 'databaseOutput', 2]);
  form.button('OK').click(); await flush();
  value = 'services'; changed({ affectsConfiguration: changedKey => changedKey === key });
  assert.equal(restarted.viewContainers.get('rocketbrain.results'), services,
    'changing the setting outside the Rocketbrain dialog relocates the live view');
  value = 'editor'; changed({ affectsConfiguration: changedKey => changedKey === key });
  assert.equal(restarted.viewContainers.get('rocketbrain.results'), output,
    'Editor renders in its SQL view zone while the Output view stays in Database Output');
  value = 'databaseOutput';
  const editorSettings = createWorkbench('datagrip', false, 1, [], {
    configurationService, externalCommands: { 'rocketbrain.results.canChangeLocation': () => true } });
  form = await open(editorSettings);
  form.field.value = 'editor'; form.field.listeners.get('change')();
  form.button('Cancel').click();
  assert.equal(value, 'databaseOutput', 'Cancel does not enable Editor results');
  form = await open(editorSettings);
  form.field.value = 'editor'; form.field.listeners.get('change')();
  form.button('Apply').click(); await flush();
  assert.equal(value, 'editor');
  assert.deepEqual(writes.at(-1), [key, 'editor', 2]);
  form.button('OK').click(); await flush();
  const editorRestarted = createWorkbench('datagrip', false, 1, [], { configurationService });
  form = await open(editorRestarted);
  assert.equal(form.field.value, 'editor', 'saved Editor location reopens after restart');
  form.button('Cancel').click();
});

test('Editor results reserve a view zone below SQL and keep one overlay through reanchoring', async () => {
  const placements = [], messages = [], zoneMap = new Map();
  let modelContentChanged;
  const auxiliaryWindow = { vscodeWindowId: 7 };
  const auxiliaryDocument = { defaultView: auxiliaryWindow,
    createElement: () => ({ style: {}, ownerDocument: auxiliaryDocument }) };
  let editorDom = { id: 'sql-editor', ownerDocument: auxiliaryDocument };
  const model = { uri: { toString: () => 'file:///query.sql' }, getLanguageId: () => 'sql',
    getLineCount: () => 8, onDidChangeContent(listener) { modelContentChanged = listener; return { dispose() {} }; } };
  const editor = { getModel: () => model, getDomNode: () => editorDom,
    changeViewZones(callback) { callback({ addZone(zone) { zoneMap.set('zone-1', zone); return 'zone-1'; },
      removeZone(id) { zoneMap.delete(id); }, layoutZone() {} }); },
    onDidChangeModel() { return { dispose() {} }; } };
  const overlay = { container: { style: {} }, claim(_owner, targetWindow) { placements.push(['claim', targetWindow]); },
    setAnchorElement(node, clip) { placements.push(['anchor', node, clip]); },
    onMessage() { return { dispose() {} }; },
    setHtml(html) { placements.push(['html', html]); },
    postMessage(message) { messages.push(message); return Promise.resolve(true); },
    focus() { placements.push('focus'); }, release() {}, dispose() {} };
  const webviewService = { createWebviewOverlay() { placements.push('create'); return overlay; } };
  const configurationService = { keys: () => ({ default: [] }), getValue: key =>
    key === 'rocketbrain.database.showResultsIn' ? 'editor' : undefined,
    inspect: () => ({}), async updateValue() {} };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    activeTextEditorControl: editor, webviewService, configurationService });
  const open = afterLineNumber => workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.open', {
    uri: 'file:///query.sql', afterLineNumber, extensionRoot: 'file:///extension', token: 'a'.repeat(64)
  });
  assert.equal(await open(3) && zoneMap.get('zone-1').afterLineNumber, 3);
  assert.equal(placements.find(item => Array.isArray(item) && item[0] === 'claim')[1], auxiliaryWindow,
    'the overlay is claimed in the SQL editor window, not the main workbench window');
  assert.equal(zoneMap.get('zone-1').domNode.ownerDocument, auxiliaryDocument);
  assert.equal(placements.filter(item => item === 'create').length, 1);
  assert.ok((await open(5)).script.includes('/extension/dist/results.js'));
  assert.equal(zoneMap.get('zone-1').afterLineNumber, 5);
  assert.equal(placements.filter(item => item === 'create').length, 1, 'the webview is not recreated for a second query');
  await workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.setHtml', '<html>grid</html>');
  await workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.postMessage', { type: 'results' });
  assert.equal(placements.find(item => Array.isArray(item) && item[0] === 'html')[1], '<html>grid</html>');
  assert.deepEqual(messages, [{ type: 'results' }]);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.open', {
    uri: 'file:///other.sql', afterLineNumber: 1, extensionRoot: 'file:///extension', token: 'a'.repeat(64) }), false);
  modelContentChanged({ changes: [{ range: { startLineNumber: 1, endLineNumber: 1 }, text: '\n' }] });
  assert.equal(zoneMap.get('zone-1').afterLineNumber, 6,
    'edits above the query move its result zone without destroying the editable grid');
  editorDom = { id: 'moved-editor', ownerDocument: { defaultView: { vscodeWindowId: 1 } } };
  assert.equal(await open(5), false, 'cross-window reparenting cannot destroy a retained draft');
  assert.equal(zoneMap.get('zone-1').afterLineNumber, 6);
});

test('Editor results stack independent grids beneath two SQL statements and retain each overlay', async () => {
  const zoneMap = new Map(), overlays = [], contentListeners = new Set();
  let nextZone = 0;
  const editorWindow = { vscodeWindowId: 9 };
  const editorDocument = { defaultView: editorWindow,
    createElement: () => ({ style: {}, ownerDocument: editorDocument }) };
  let editorDom = { ownerDocument: editorDocument };
  const model = { uri: { toString: () => 'file:///stack.sql' }, getLanguageId: () => 'sql',
    getLineCount: () => 12, onDidChangeContent(listener) { contentListeners.add(listener);
      return { dispose() { contentListeners.delete(listener); } }; } };
  const editor = { getModel: () => model, getDomNode: () => editorDom,
    changeViewZones(callback) { callback({ addZone(zone) { const id = `zone-${++nextZone}`;
      zoneMap.set(id, zone); return id; }, removeZone(id) { zoneMap.delete(id); }, layoutZone() {} }); },
    onDidChangeModel() { return { dispose() {} }; } };
  const webviewService = { createWebviewOverlay() {
    const overlay = { container: { style: {} }, messages: [], claimedWindow: null, anchor: null,
      claim(_owner, targetWindow) { this.claimedWindow = targetWindow; },
      setAnchorElement(node) { this.anchor = node; },
      onMessage() { return { dispose() {} }; }, setHtml(html) { this.html = html; },
      postMessage(message) { this.messages.push(message); return Promise.resolve(true); },
      focus() {}, release() {}, dispose() { this.disposed = true; } };
    overlays.push(overlay); return overlay;
  } };
  const configurationService = { keys: () => ({ default: [] }), getValue: key =>
    key === 'rocketbrain.database.showResultsIn' ? 'editor' : undefined,
    inspect: () => ({}), async updateValue() {} };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    activeTextEditorControl: editor, webviewService, configurationService });
  const open = (resultId, afterLineNumber) => workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.open', {
    resultId, uri: 'file:///stack.sql', afterLineNumber,
    extensionRoot: 'file:///extension', token: 'b'.repeat(64) });
  assert.ok(await open(1, 2));
  assert.ok(await open(2, 6));
  assert.deepEqual([...zoneMap.values()].map(zone => zone.afterLineNumber), [2, 6]);
  assert.equal(overlays.length, 2);
  assert.ok(overlays.every(overlay => overlay.claimedWindow === editorWindow));
  assert.notEqual(overlays[0].anchor, overlays[1].anchor);
  await workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.setHtml', { resultId: 1, html: 'first grid' });
  await workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.setHtml', { resultId: 2, html: 'second grid' });
  await workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.postMessage', { resultId: 2, message: { type: 'results', id: 2 } });
  assert.deepEqual(overlays.map(overlay => overlay.html), ['first grid', 'second grid']);
  assert.deepEqual(overlays.map(overlay => overlay.messages), [[], [{ type: 'results', id: 2 }]]);
  for (const listener of [...contentListeners]) listener({ changes: [{
    range: { startLineNumber: 1, endLineNumber: 1 }, text: '\n' }] });
  assert.deepEqual([...zoneMap.values()].map(zone => zone.afterLineNumber), [3, 7],
    'edits above both statements retain their separate grid positions');
  await workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.hide', 1);
  assert.equal(zoneMap.size, 1);
  assert.equal(overlays[0].container.style.display, 'none');
  assert.equal(overlays[1].container.style.display, '');
  assert.ok(await open(1, 3));
  assert.equal(overlays.length, 2, 'reopening one result retains its original webview and draft state');
  editorDom = { ownerDocument: { defaultView: { vscodeWindowId: 10 } } };
  assert.equal(await open(3, 9), false, 'a second window cannot reparent the retained grids');
  assert.equal(zoneMap.size, 2);
  await workbench.commands.executeCommand('rocketbrain.desktop.inlineResults.dispose', 1);
  assert.equal(overlays[0].disposed, true);
  assert.equal(overlays[1].disposed, undefined);
  assert.equal(zoneMap.size, 1);
});

test('IntelliJ Run Anything opens a focused central popup and dispatches only a selected debug configuration', async () => {
  const executed = [];
  let workbench;
  const catalog = { sessionId: 'run-session', defaultDirectory: '/workspace/demo', directories: [
    { label: 'demo', description: 'Project', detail: '/workspace/demo', contextRoot: '/workspace/demo' },
  ], rows: [
    { id: 'run', kind: 'configuration', label: 'Run fixture', description: 'demo.Main', detail: '' },
    { id: 'task', kind: 'task', label: 'mvn compile', description: 'demo', detail: '/workspace/demo' },
  ] };
  const externalCommands = {
    'rocketbrain.java.workbench.runAnything': () => workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'),
    'rocketbrain.java.workbench.runAnythingCatalog': () => catalog,
    'rocketbrain.java.workbench.runAnythingExecute': request => executed.push(request),
  };
  workbench = createWorkbench('intellij', false, 1, [], { externalCommands });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-run-anything-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const key = (value, options = {}) => dialog().listeners.get('keydown')({ key: value,
    shiftKey: false, altKey: false, preventDefault() {}, stopPropagation() {}, ...options });
  await workbench.commands.executeCommand('rocketbrain.java.workbench.runAnything'); await flush();
  assert.equal(dialog().attributes.get('aria-label'), 'Run Anything');
  assert.equal(dialog().attributes.get('aria-modal'), 'true');
  assert.equal(workbench.activeElement, find(element => element.attributes.get('aria-label') === 'Run Anything query'));
  assert.equal(find(element => element.attributes.get('aria-label') === 'Choose working directory').textContent, 'demo ▾');
  assert.ok(find(element => element.tag === 'strong' && element.textContent === 'Run fixture'));
  assert.ok(workbench.events.some(event => event[0] === 'activate' &&
    event[1] === 'onCommand:rocketbrain.java.workbench.runAnything'));
  key('ArrowDown'); key('Enter', { shiftKey: true }); await flush();
  assert.equal(executed.length, 0, 'a task is not a debug configuration');
  assert.ok(dialog(), 'invalid debug selection leaves the popup open');
  key('ArrowUp'); key('Enter', { shiftKey: true }); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(executed)), [{ sessionId: 'run-session', rowId: 'run', debug: true,
    currentFileDirectory: false }]);
  assert.equal(dialog(), undefined);
});

test('Run Anything honors Shift and Alt when a suggestion is clicked', async () => {
  const executed = [];
  const catalog = { sessionId: 'mouse-selection', defaultDirectory: '/workspace/demo', directories: [], rows: [
    { id: 'run', kind: 'configuration', label: 'Run fixture', description: '', detail: '' },
    { id: 'http', kind: 'http', label: 'Send fixture', description: '', detail: '' },
    { id: 'task', kind: 'task', label: 'mvn test', description: '', detail: '' },
  ] };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.workbench.runAnythingCatalog': () => catalog,
    'rocketbrain.java.workbench.runAnythingExecute': request => executed.push(request),
  } });
  const popup = () => workbench.root.querySelector('.rb-run-anything-backdrop');
  const rows = () => popup().children[0].children.find(element => element.className === 'rb-run-anything-results').children;
  const click = (index, modifiers) => rows()[index].listeners.get('click')({ shiftKey: false, altKey: false, ...modifiers });
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  click(2, { shiftKey: true }); await flush();
  assert.equal(executed.length, 0, 'Shift on a task must not silently run it');
  assert.ok(popup(), 'unsupported Shift selection keeps the popup open');
  click(0, { shiftKey: true }); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(executed[0])), { sessionId: 'mouse-selection', rowId: 'run',
    debug: true, currentFileDirectory: false });
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  click(1, { shiftKey: true }); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(executed[1])), { sessionId: 'mouse-selection', rowId: 'http',
    debug: true, currentFileDirectory: false });
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  click(2, { altKey: true }); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(executed[2])), { sessionId: 'mouse-selection', rowId: 'task',
    debug: false, currentFileDirectory: true });
});

test('IntelliJ Run Anything keeps the query through directory choice and cancels without execution', async () => {
  const executed = [], opened = [];
  const recent = { folderUri: { fsPath: '/workspace/recent', path: '/workspace/recent',
    toString: () => 'file:///workspace/recent' }, label: 'Recent project' };
  const catalog = { sessionId: 'run-session', defaultDirectory: '/workspace/demo', directories: [
    { label: 'demo', description: 'Project', detail: '/workspace/demo', contextRoot: '/workspace/demo' },
    { label: 'other', description: 'Workspace', detail: '/workspace/other', contextRoot: '/workspace/other' },
  ], rows: [] };
  const workbench = createWorkbench('intellij', false, 1, [], { recentProjects: [recent], externalCommands: {
    'rocketbrain.java.workbench.runAnythingCatalog': () => catalog,
    'rocketbrain.java.workbench.runAnythingExecute': request => executed.push(request),
    'rocketbrain.java.openProject': request => opened.push(request),
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-run-anything-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const key = (value, options = {}) => dialog().listeners.get('keydown')({ key: value,
    shiftKey: false, altKey: false, preventDefault() {}, stopPropagation() {}, ...options });
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  const input = find(element => element.attributes.get('aria-label') === 'Run Anything query');
  input.value = 'echo fixture'; input.listeners.get('input')();
  find(element => element.attributes.get('aria-label') === 'Choose working directory').click();
  assert.ok(find(element => element.tag === 'strong' && element.textContent === 'other'));
  key('ArrowDown'); key('Enter');
  assert.equal(input.value, 'echo fixture');
  key('Escape');
  assert.equal(dialog(), undefined);
  assert.equal(executed.length, 0, 'Escape never dispatches the terminal command');
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  const secondInput = find(element => element.attributes.get('aria-label') === 'Run Anything query');
  secondInput.value = 'echo fixture'; secondInput.listeners.get('input')();
  find(element => element.attributes.get('aria-label') === 'Choose working directory').click();
  key('ArrowDown'); key('Enter'); key('Enter', { altKey: true }); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(executed)), [{ sessionId: 'run-session', commandLine: 'echo fixture', debug: false,
    currentFileDirectory: true, selectedDirectory: '/workspace/other' }]);
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  const thirdInput = find(element => element.attributes.get('aria-label') === 'Run Anything query');
  thirdInput.value = 'open'; thirdInput.listeners.get('input')();
  assert.ok(find(element => element.tag === 'strong' && element.textContent === 'Recent project'));
  key('Enter'); await flush();
  assert.equal(opened.length, 1);
  assert.equal(opened[0].uri, recent.folderUri);
});

test('Run Anything opens the selected remote recent workspace with its authority', async () => {
  const uri = { fsPath: 'C:\\Projects\\Remote.code-workspace', path: '/C:/Projects/Remote.code-workspace',
    toString: () => 'file:///C:/Projects/Remote.code-workspace' };
  const workbench = createWorkbench('intellij', false, 1, [], { recentProjects: [
    { workspace: { configPath: uri }, remoteAuthority: 'ssh-remote+host', label: 'Remote workspace' }
  ], externalCommands: {
    'rocketbrain.java.workbench.runAnythingCatalog': () => ({ sessionId: 'remote', directories: [], rows: [] }),
    'rocketbrain.searchEverywhere.closeSession': () => {},
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  const popup = workbench.root.querySelector('.rb-run-anything-backdrop');
  const input = popup.children[0].children.find(element => element.attributes.get('aria-label') === 'Run Anything query');
  input.value = 'open'; input.listeners.get('input')();
  popup.children[0].listeners.get('keydown')({ key: 'Enter', shiftKey: false, altKey: false,
    preventDefault() {}, stopPropagation() {} });
  await flush();
  const opened = workbench.events.find(event => event[0] === 'open-window');
  assert.equal(opened?.[1]?.[0]?.workspaceUri, uri);
  assert.deepEqual(JSON.parse(JSON.stringify(opened?.[2])), { remoteAuthority: 'ssh-remote+host' });
  assert.equal(workbench.events.some(event => event[0] === 'command' && event[1] === 'workbench.action.openRecent'), false);
});

test('IntelliJ Run Anything completes a suggestion with Space and lists IDE commands from question mark', async () => {
  const selected = [], actions = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.workbench.runAnythingCatalog': () => ({ sessionId: 'completion', directories: [],
      rows: [{ id: 'compile', kind: 'task', label: 'mvn compile', description: 'demo', detail: '' }] }),
    'rocketbrain.java.workbench.runAnythingExecute': request => selected.push(request),
    'rocketbrain.searchEverywhere.collect': request => ({ revision: request.revision, items: [
      { id: `${request.revision}:0`, type: 'action', label: 'Build Project', description: 'Build' },
    ] }),
    'rocketbrain.searchEverywhere.openResult': request => actions.push(request),
    'rocketbrain.searchEverywhere.closeSession': () => {},
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-run-anything-backdrop')?.children[0];
  const input = () => descendants(dialog()).find(element => element.attributes.get('aria-label') === 'Run Anything query');
  const key = value => dialog().listeners.get('keydown')({ key: value, shiftKey: false, altKey: false,
    preventDefault() {}, stopPropagation() {} });
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  input().value = 'mvn'; input().listeners.get('input')(); key(' ');
  assert.equal(input().value, 'mvn compile ');
  key('Enter'); await flush();
  assert.equal(selected.length, 1);
  assert.equal(selected[0].rowId, 'compile');
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  input().value = '?'; input().listeners.get('input')(); await flush(); await flush();
  assert.ok(descendants(dialog()).some(element => element.tag === 'strong' && element.textContent === 'Build Project'));
  key('Enter'); await flush();
  assert.equal(dialog(), undefined);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].id, '1:0');
});

test('Run Anything command actions release the popup before opening Settings and keep the action session until dispatch', async () => {
  const sequence = [];
  let workbench;
  workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.workbench.runAnythingCatalog': () => ({ sessionId: 'action-session', directories: [], rows: [] }),
    'rocketbrain.searchEverywhere.collect': request => ({ revision: request.revision, items: [
      { id: `${request.revision}:0`, type: 'action', label: 'Settings', description: 'IDE' },
    ] }),
    'rocketbrain.searchEverywhere.openResult': async () => {
      sequence.push('dispatch');
      assert.equal(workbench.root.querySelector('.rb-run-anything-backdrop'), undefined);
      await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
      assert.ok(workbench.root.querySelector('.rb-settings-backdrop'), 'the selected native Settings dialog opens');
    },
    'rocketbrain.searchEverywhere.closeSession': () => sequence.push('close-session'),
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.runAnythingDialog'); await flush();
  const popup = workbench.root.querySelector('.rb-run-anything-backdrop');
  const input = popup.children[0].children.find(element => element.attributes.get('aria-label') === 'Run Anything query');
  input.value = '?settings'; input.listeners.get('input')(); await flush(); await flush();
  popup.children[0].listeners.get('keydown')({ key: 'Enter', shiftKey: false, altKey: false,
    preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.deepEqual(sequence, ['dispatch', 'close-session']);
});

test('Search Everywhere header and Navigate entry open one central popup with tabs, scope, filters and Find transfer', async () => {
  const queries = [], opened = [], closed = [];
  let workbench;
  const externalCommands = {
    'rocketbrain.searchEverywhere': () => workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog'),
    'rocketbrain.searchEverywhere.collect': request => {
      queries.push(request);
      return { revision: request.revision, recent: !request.query,
        items: [{ id: `${request.revision}:0`, type: 'file', label: request.query ? 'Main.java' : 'Recent.java',
          description: 'src/Main.java', preview: '', external: false }] };
    },
    'rocketbrain.searchEverywhere.openResult': request => { opened.push(request); },
    'rocketbrain.searchEverywhere.closeSession': sessionId => { closed.push(sessionId); },
  };
  workbench = createWorkbench('intellij', false, 1, [], { externalCommands });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-search-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  const keyboard = (key, other = {}) => dialog().listeners.get('keydown')({ key, ctrlKey: false, altKey: false,
    shiftKey: false, preventDefault() {}, stopPropagation() {}, ...other });
  assert.ok(workbench.menus.some(row => row.id === 'go' && row.item.command?.id === 'rocketbrain.searchEverywhere'));
  assert.ok(workbench.menuRegistry.getMenuItems('main').some(item => item.submenu === 'go' &&
    item.title?.value === 'Navigate' && item.title?.original === 'Go'));
  workbench.button('Search Everywhere').click(); await flush(); await flush();
  assert.equal(dialog().attributes.get('aria-modal'), 'true');
  assert.equal(find(element => element.tag === 'input' && element.attributes.get('aria-label') === 'Search Everywhere query'), workbench.activeElement);
  assert.ok(find(element => element.className === 'rb-search-result-name' && element.textContent === 'Recent.java'));
  assert.ok(button('All') && button('Classes') && button('Files') && button('Symbols') && button('Actions') && button('Text'));
  assert.equal(button('Git'), undefined);
  keyboard('Tab'); await flush();
  assert.equal(button('Classes').attributes.get('aria-selected'), 'true');
  keyboard('n', { altKey: true }); await flush();
  assert.equal(find(element => element.tag === 'input' && element.type === 'checkbox').checked, true);
  keyboard('Shift'); keyboard('Shift'); await flush();
  assert.equal(find(element => element.tag === 'input' && element.type === 'checkbox').checked, false);
  keyboard('n', { altKey: true }); await flush();
  assert.equal(find(element => element.tag === 'input' && element.type === 'checkbox').checked, true);
  button('Files').click(); await flush();
  const input = find(element => element.attributes.get('aria-label') === 'Search Everywhere query');
  input.value = 'Main'; input.listeners.get('input')();
  button('Files').click(); await flush();
  assert.equal(queries.at(-1).tab, 'files');
  assert.equal(queries.at(-1).scope, 'all');
  button('Filter').click();
  assert.ok(find(element => element.textContent === 'File types'));
  button('Actions').click(); await flush();
  assert.equal(find(element => element.attributes.get('aria-label') === 'Open in Find Tool Window').disabled, true);
  button('Files').click(); await flush();
  keyboard('Enter'); await flush();
  assert.equal(opened.length, 1);
  assert.equal(dialog(), undefined);
  assert.equal(closed.length, 1);

  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'files' });
  await flush();
  const again = find(element => element.attributes.get('aria-label') === 'Search Everywhere query');
  again.value = 'needle'; again.listeners.get('input')();
  button('Files').click(); await flush();
  button('Open in Find').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.ok(workbench.events.some(event => event[1] === 'workbench.action.findInFiles' && event[2]?.query === 'needle'));
});

test('Search Everywhere Text filter exposes case, word and regex controls to its collector', async () => {
  const queries = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.searchEverywhere.collect': request => { queries.push(request);
      return { revision: request.revision, items: [] }; },
    'rocketbrain.searchEverywhere.closeSession': () => {}
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-search-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog'); await flush();
  button('Text').click(); await flush();
  button('Filter').click();
  for (const label of ['Match case', 'Whole words', 'Regular expression']) {
    const checkbox = find(element => element.tag === 'input' && element.attributes.get('aria-label') === label);
    assert.ok(checkbox);
    checkbox.checked = true; checkbox.listeners.get('change')(); await flush();
  }
  for (const key of ['matchCase', 'wholeWords', 'regex']) assert.equal(queries.at(-1).textOptions[key], true);
  button('Files').click(); await flush(); button('Text').click(); await flush();
  for (const key of ['matchCase', 'wholeWords', 'regex']) assert.equal(queries.at(-1).textOptions[key], true);
  const input = find(element => element.attributes.get('aria-label') === 'Search Everywhere query');
  input.value = 'n\\w+dle'; input.listeners.get('input')(); button('Text').click(); await flush();
  button('Open in Find').click(); await flush();
  const findCommand = workbench.events.find(event => event[1] === 'workbench.action.findInFiles');
  assert.equal(findCommand[2].query, 'n\\w+dle');
  assert.equal(findCommand[2].isRegex, true);
  assert.equal(findCommand[2].isCaseSensitive, true);
  assert.equal(findCommand[2].matchWholeWord, true);
});

test('DataGrip Search Everywhere filters current database kinds without claiming All Places', async () => {
  const queries = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.searchEverywhere.collect': request => {
      queries.push(request); return { revision: request.revision, items: [], databaseScope: 'sakila' };
    },
    'rocketbrain.searchEverywhere.closeSession': () => {}
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-search-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog'); await flush();
  const scope = find(element => element.tag === 'input' && element.type === 'checkbox');
  scope.checked = true; scope.listeners.get('change')(); await flush();
  button('Database').click(); await flush();
  assert.equal(scope.parentElement.hidden, true, 'All Places is a file scope, not a database scope');
  assert.equal(scope.checked, false);
  assert.equal(find(element => element.attributes.get('aria-label') === 'Database search scope').textContent,
    'Current schema: sakila (this connection)');
  assert.equal(button('Open in Find').disabled, true,
    'the file Find handoff must not pretend to display database objects');
  button('Filter').click();
  assert.ok(find(element => element.textContent === 'Database object types'));
  const views = find(element => element.tag === 'label' && element.children.some(child => child.textContent === 'Views'));
  assert.ok(views);
  const checkbox = views.children.find(child => child.tag === 'input');
  checkbox.checked = false; checkbox.listeners.get('change')(); await flush();
  assert.equal(queries.at(-1).tab, 'database');
  assert.equal(queries.at(-1).scope, 'project');
  assert.equal(queries.at(-1).databaseKinds.includes('view'), false);
  assert.equal(queries.at(-1).databaseKinds.includes('table'), true);
  button('All').click(); await flush();
  assert.equal(scope.parentElement.hidden, false);
  assert.equal(scope.checked, true, 'the prior non-project selection returns outside the database tab');
  assert.equal(queries.at(-1).scope, 'all');
  assert.equal(queries.at(-1).databaseKinds, undefined);
});

test('DataGrip Database search selects only listed schemas on one connection and restores current scope', async () => {
  const queries = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.searchEverywhere.collect': request => {
      queries.push(request); return { revision: request.revision, items: [], databaseScope: 'inventory' };
    },
    'rocketbrain.searchEverywhere.databaseSchemas': () => ({ revision: 5, dialect: 'mysql',
      current: 'inventory', schemas: ['inventory', 'reporting'], limited: false }),
    'rocketbrain.searchEverywhere.closeSession': () => {}
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-search-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'database' });
  await flush();
  const scopeButton = find(element => element.attributes.get('aria-label') === 'Database search scope');
  assert.equal(scopeButton.textContent, 'Current schema: inventory (this connection)');
  scopeButton.click(); await flush();
  const reporting = find(element => element.tag === 'label' && element.children.some(child => child.textContent === 'reporting'));
  assert.ok(reporting);
  const reportingCheck = reporting.children.find(child => child.tag === 'input');
  reportingCheck.checked = true; reportingCheck.listeners.get('change')();
  button('Apply schemas').click(); await flush();
  assert.deepEqual(Array.from(queries.at(-1).databaseSchemas), ['inventory', 'reporting']);
  assert.equal(queries.at(-1).databaseScopeRevision, 5);
  assert.equal(scopeButton.textContent, 'Schemas: inventory, reporting (this connection)');
  const input = find(element => element.attributes.get('aria-label') === 'Search Everywhere query');
  input.value = '/tables film'; input.listeners.get('input')();
  button('Database').click(); await flush();
  assert.equal(queries.at(-1).query, '/tables film');
  assert.deepEqual(Array.from(queries.at(-1).databaseSchemas), ['inventory', 'reporting']);
  const footer = find(element => element.className === 'rb-search-footer');
  assert.match(footer.textContent, /inventory, reporting on this connection/);
  scopeButton.click(); await flush();
  button('Current schema only: inventory').click(); await flush();
  assert.equal(queries.at(-1).databaseSchemas, undefined);
  assert.equal(scopeButton.textContent, 'Current schema: inventory (this connection)');
});

test('DataGrip Database scope ignores a schema list returned after the popup changes tabs', async () => {
  let releaseList;
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.searchEverywhere.collect': request => ({ revision: request.revision, items: [], databaseScope: 'inventory' }),
    'rocketbrain.searchEverywhere.databaseSchemas': () => new Promise(resolve => { releaseList = resolve; }),
    'rocketbrain.searchEverywhere.closeSession': () => {}
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-search-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'database' });
  await flush();
  find(element => element.attributes.get('aria-label') === 'Database search scope').click(); await flush();
  button('Files').click();
  releaseList({ revision: 2, dialect: 'mysql', current: 'inventory', schemas: ['inventory', 'reporting'], limited: false });
  await flush();
  assert.equal(find(element => element.className.includes('rb-search-schema-panel')).hidden, true);
  assert.equal(find(element => element.textContent === 'reporting'), undefined);
});

test('Search Everywhere Text handoff preserves file types and starts a scoped Find search', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.searchEverywhere.collect': request => ({ revision: request.revision, items: [] }),
    'rocketbrain.searchEverywhere.closeSession': () => {}
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-search-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog', { tab: 'text' });
  await flush();
  const input = find(element => element.attributes.get('aria-label') === 'Search Everywhere query');
  input.value = 'order'; input.listeners.get('input')(); button('Text').click(); await flush();
  button('Filter').click();
  for (const label of ['Java', 'Kotlin', 'Other']) {
    const option = find(element => element.tag === 'label' && element.children.some(child => child.textContent === label));
    assert.ok(option, label);
    const checkbox = option.children.find(child => child.tag === 'input');
    checkbox.checked = false; checkbox.listeners.get('change')(); await flush();
  }
  const sqlOption = find(element => element.tag === 'label' && element.children.some(child => child.textContent === 'SQL'));
  const sqlCheckbox = sqlOption.children.find(child => child.tag === 'input');
  sqlCheckbox.checked = false; sqlCheckbox.listeners.get('change')(); await flush();
  assert.equal(button('Open in Find').disabled, true);
  sqlCheckbox.checked = true; sqlCheckbox.listeners.get('change')(); await flush();
  assert.equal(button('Open in Find').disabled, false);
  button('Open in Find').click(); await flush();
  const findCommand = workbench.events.find(event => event[1] === 'workbench.action.findInFiles');
  assert.deepEqual(JSON.parse(JSON.stringify(findCommand[2])), { query: 'order', isCaseSensitive: false,
    matchWholeWord: false, isRegex: false, filesToInclude: '**/*.{sql}',
    filesToExclude: '**/{node_modules,.git}/**', showIncludesExcludes: true,
    triggerSearch: true });
});

test('Search Everywhere discards late results and Escape closes the popup session', async () => {
  let workbench, releaseOld;
  const closed = [];
  const externalCommands = {
    'rocketbrain.searchEverywhere.collect': request => request.query === 'old'
      ? new Promise(resolve => { releaseOld = () => resolve({ revision: request.revision,
        items: [{ id: `${request.revision}:0`, type: 'file', label: 'Old.java', description: 'src/Old.java' }] }); })
      : { revision: request.revision, items: [{ id: `${request.revision}:0`, type: 'file',
        label: 'New.java', description: 'src/New.java' }] },
    'rocketbrain.searchEverywhere.closeSession': id => closed.push(id),
  };
  workbench = createWorkbench('intellij', false, 1, [], { externalCommands });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-search-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const button = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.searchEverywhereDialog'); await flush();
  const input = find(element => element.attributes.get('aria-label') === 'Search Everywhere query');
  input.value = 'old'; input.listeners.get('input')(); button('Files').click(); await flush();
  assert.equal(typeof releaseOld, 'function');
  input.value = 'new'; input.listeners.get('input')(); button('Files').click(); await flush();
  releaseOld(); await flush();
  assert.ok(find(element => element.className === 'rb-search-result-name' && element.textContent === 'New.java'));
  assert.equal(find(element => element.className === 'rb-search-result-name' && element.textContent === 'Old.java'), undefined);
  dialog().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.equal(dialog(), undefined);
  assert.equal(closed.length, 1);
});

test('Plugins stage compatible extension changes, install VSIX and expose repository and restart state', async () => {
  const calls = [];
  let enabled = false;
  const extension = {
    identifier: { id: 'example.tool' }, displayName: 'Example Tool', publisher: 'Example',
    publisherDisplayName: 'Example', version: '1.0.0', description: 'Example extension',
    isBuiltin: false, local: { identifier: { id: 'example.tool' } },
    runtimeState: { action: 'reloadWindow' },
  };
  const uri = { scheme: 'file', fsPath: 'C:\\Packages\\example.vsix', toString: () => 'file:///C:/Packages/example.vsix' };
  const extensionsService = {
    whenInitialized: Promise.resolve(),
    async queryLocal() { calls.push(['queryLocal']); return [extension]; },
    async queryGallery() { calls.push(['queryGallery']); return { firstPage: [] }; },
    async install(item) { calls.push(['install', item]); return extension; },
    async setEnablement(item, state) { calls.push(['setEnablement', item.identifier.id, state]); enabled = state === 12; return [true]; },
    async updateRunningExtensions() { calls.push(['restartExtensions']); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], {
    extensionsService,
    galleryService: { isEnabled: () => false },
    enablementService: { isEnabled: () => enabled, canChangeEnablement: () => true },
    fileDialogService: { async showOpenDialog() { calls.push(['diskPicker']); return [uri]; } },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = predicate => descendants(dialog()).find(predicate);
  const action = label => find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'plugins' });
  await flush();
  assert.ok(action('Example Tool'));
  assert.ok(action('Enable'));
  action('Enable').click();
  assert.ok(action('Disable'));
  action('Cancel').click();
  assert.equal(calls.some(call => call[0] === 'setEnablement'), false);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'plugins' });
  await flush();
  action('Enable').click(); action('Apply').click(); await flush();
  assert.deepEqual(calls.find(call => call[0] === 'setEnablement'), ['setEnablement', 'example.tool', 12]);
  assert.ok(action('Disable'));
  action('Disable').click(); action('Apply').click(); await flush();
  assert.deepEqual(calls.filter(call => call[0] === 'setEnablement').at(-1), ['setEnablement', 'example.tool', 10]);
  action('Install from Disk…').click(); await flush();
  assert.equal(calls.some(call => call[0] === 'install'), false, 'file pick remains staged');
  action('Apply').click(); await flush();
  assert.equal(calls.find(call => call[0] === 'install')?.[1], uri);
  action('Marketplace').click(); await flush();
  assert.ok(descendants(dialog()).some(element => String(element.textContent).includes('No compatible extension repository is configured')));
  assert.equal(calls.some(call => call[0] === 'queryGallery'), false);
  action('Restart Application').click(); await flush();
  assert.ok(workbench.events.some(event => event[1] === 'workbench.action.reloadWindow'));
  action('OK').click(); await flush();
  assert.equal(dialog(), undefined);
});

test('recent changes show saved revisions in date order and use the native history comparison', async () => {
  const resource = path => ({ path, toString: () => path });
  const project = resource('/project/Account.java'), elsewhere = resource('/other/Ignore.java');
  const entry = (id, timestamp, resource) => ({ id, timestamp, workingCopy: { name: resource.path.split('/').at(-1), resource } });
  const requested = [];
  const workbench = createWorkbench('intellij', false, 1, [], {
    history: { async getAll() { return [project, elsewhere]; }, async getEntries(uri) {
      requested.push(uri);
      return [entry('first', 1000, uri), entry('latest', 2000, uri)];
    } },
    isInsideWorkspace: value => value.path.startsWith('/project/')
  });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.recentChanges');
  assert.deepEqual(requested, [project]);
  assert.deepEqual(Array.from(workbench.picker.items, item => item.entry.id), ['latest', 'first']);
  workbench.picker.selectedItems = [workbench.picker.items[0]];
  workbench.picker.accept();
  const selected = workbench.events.at(-1);
  assert.equal(selected[1], 'workbench.action.localHistory.compareWithPrevious');
  assert.equal(selected[2].handle, 'latest');
  assert.equal(selected[2].uri, project);
});

test('recent changes lists each dirty workspace editor once and compares the exact resource with disk', async () => {
  const resource = (path, scheme = 'file') => ({ path, scheme, toString: () => scheme + ':' + path });
  const dirty = resource('/workspace/Dirty.java');
  const outside = resource('/elsewhere/Ignore.java');
  const scratch = resource('/workspace/Scratch.java', 'untitled');
  const saved = resource('/workspace/Saved.java');
  const item = (uri, isDirty) => ({ editor: { resource: uri, isDirty: () => isDirty, getName: () => uri.path.split('/').at(-1) } });
  const workbench = createWorkbench('intellij', false, 1, [], {
    editors: [item(dirty, true), item(dirty, true), item(outside, true), item(scratch, true), item(saved, false)],
    history: { async getAll() { return []; }, async getEntries() { assert.fail('Unexpected saved entries'); } },
    isInsideWorkspace: uri => uri.path.startsWith('/workspace/')
  });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.recentChanges');
  assert.deepEqual(Array.from(workbench.picker.items, choice => [choice.label, choice.description]), [['Dirty.java', 'Unsaved']]);
  workbench.picker.selectedItems = [workbench.picker.items[0]];
  workbench.picker.accept();
  assert.equal(workbench.events.at(-1)[1], 'workbench.files.action.compareWithSaved');
  assert.equal(workbench.events.at(-1)[2], dirty);
});

test('source-control comparison follows the focused Git row regardless of click settings', async () => {
  const resource = name => ({ toString: () => name });
  const sourceUri = resource('file:///repo/Change.txt');
  const head = resource('git:///repo/Change.txt?head'), index = resource('git:///repo/Change.txt?index');
  const provider = { providerId: 'git' };
  const group = { provider };
  const row = { sourceUri, resourceGroup: group, multiDiffEditorOriginalUri: head, multiDiffEditorModifiedUri: index };
  provider.groups = [group];
  group.resources = [row];
  const workbench = createWorkbench('intellij', false, 1, [], { focusedRows: [row] });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.showSelectedChange');
  assert.equal(workbench.events.some(event => event[0] === 'open-editor'), false);
  workbench.focus('workbench.parts.sidebar', 'workbench.scm');
  await workbench.commands.executeCommand('rocketbrain.desktop.showSelectedChange');
  const [, compare] = workbench.events.at(-1);
  assert.equal(compare.original.resource, head);
  assert.equal(compare.modified.resource, index);
});

test('Git and Commit resolve actions list only merge conflicts and open the native merge editor', async () => {
  const uri = value => ({ path: value, fsPath: value, toString: () => `file:${value}` });
  const first = uri('/repo/src/First.java'), second = uri('/repo/src/Second.java');
  const group = { id: 'merge', resources: [{ sourceUri: first }, { sourceUri: second }] };
  const providerListeners = new Set();
  const provider = {
    id: 'git-provider', providerId: 'git', name: 'repo', rootUri: uri('/repo'),
    groups: [group, { id: 'workingTree', resources: [{ sourceUri: uri('/repo/src/Unrelated.java') }] }],
    onDidChangeResources(fn) { providerListeners.add(fn); return { dispose() { providerListeners.delete(fn); } }; },
    onDidChangeResourceGroups(fn) { providerListeners.add(fn); return { dispose() { providerListeners.delete(fn); } }; }
  };
  const scm = {
    repositories: [{ id: 'repository', provider }],
    onDidAddRepository: () => ({ dispose() {} }),
    onDidRemoveRepository: () => ({ dispose() {} })
  };
  const workbench = createWorkbench('intellij', false, 1, [], {
    scm, externalCommands: { 'git.openMergeEditor': () => undefined }
  });
  await flush();
  assert.ok(workbench.menus.some(row => row.id?.id === 'RocketbrainGitMenu' &&
    row.item.command?.id === 'rocketbrain.desktop.resolveGitConflicts'));
  assert.ok(workbench.menus.some(row => row.id === 'scm-title' &&
    row.item.command?.id === 'rocketbrain.desktop.resolveGitConflicts'));
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(element => element.className === 'rb-clone-dialog rb-conflicts-dialog');
  const action = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const rows = () => descendants(dialog()).filter(element => element.className === 'rb-conflicts-row');
  await workbench.commands.executeCommand('rocketbrain.desktop.resolveGitConflicts');
  assert.deepEqual(rows().map(row => row.children[0].textContent), ['First.java', 'Second.java']);
  assert.equal(rows()[1].children[1].textContent, 'src/Second.java');
  assert.equal(rows()[1].children[2].textContent, 'repo');
  action('Cancel').click();
  assert.equal(dialog(), undefined);
  assert.equal(workbench.events.some(event => event[1] === 'git.openMergeEditor'), false);

  await workbench.commands.executeCommand('rocketbrain.desktop.resolveGitConflicts');
  rows()[1].click();
  action('Resolve Manually').click();
  await flush();
  assert.equal(dialog(), undefined);
  assert.deepEqual(workbench.events.at(-1), ['command', 'git.openMergeEditor', second]);
  assert.equal(workbench.events.some(event => event[1] === 'git.acceptMerge' || event[1] === 'git.stage'), false);

  await workbench.commands.executeCommand('rocketbrain.desktop.resolveGitConflicts');
  group.resources = [{ sourceUri: first }];
  for (const listener of providerListeners) listener();
  assert.deepEqual(rows().map(row => row.children[0].textContent), ['First.java']);
  group.resources = [];
  for (const listener of providerListeners) listener();
  assert.equal(action('Resolve Manually').disabled, true);
  assert.ok(descendants(dialog()).some(element => element.textContent === 'No unresolved Git conflicts.'));
  action('Cancel').click();
  assert.equal(providerListeners.size, 0);
});

test('Accept Right applies the prepared hunk to the editable original and rejects stale versions', async () => {
  const from = { start: 3, end: 7 }, to = { start: 4, end: 8 };
  let version = 1, started, finishDiff;
  let readonly = false;
  const edits = [];
  const model = { uri: { scheme: 'file' }, getVersionId: () => version };
  const source = { getVersionId: () => 1, getValueInRange(range) { assert.equal(range, from); return 'new line'; } };
  const position = { lineNumber: 4, equals: other => other === position };
  const selection = { isEmpty: () => true };
  const original = {
    getModel: () => model, hasTextFocus: () => true, getPosition: () => position, getSelection: () => selection,
    getSelections: () => [selection], getOption: () => readonly, pushUndoStop() { edits.push('undo'); },
    executeEdits(_source, changes) { edits.push(...changes); }
  };
  class Diff {
    getOriginalEditor() { return original; }
    getModifiedEditor() { return { getModel: () => source }; }
    waitForDiff() { return started ? new Promise(resolve => { finishDiff = resolve; }) : Promise.resolve(); }
    getDiffComputationResult() {
      return { quitEarly: false, changes2: [{
        original: { isEmpty: false, contains: line => line === 4 },
        innerChanges: [{ originalRange: to, modifiedRange: from }]
      }] };
    }
  }
  const diff = new Diff();
  const workbench = createWorkbench('intellij', false, 1, [], {
    diffClass: Diff, activeEditorPane: { getControl: () => diff }, pick: 'Inline'
  });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.compareOptions');
  assert.deepEqual(workbench.events.at(-1), ['command', 'diffEditor.setViewMode.inline']);
  await workbench.commands.executeCommand('rocketbrain.desktop.acceptRightDiff');
  assert.deepEqual(edits.map(item => typeof item === 'string' ? item : item.text), ['undo', 'new line', 'undo']);
  assert.equal(edits[1].range, to);
  readonly = true;
  await workbench.commands.executeCommand('rocketbrain.desktop.acceptRightDiff');
  assert.equal(edits.length, 3);
  readonly = false;
  started = true;
  const pending = workbench.commands.executeCommand('rocketbrain.desktop.acceptRightDiff');
  version++;
  finishDiff();
  await pending;
  assert.equal(edits.length, 3);
});

function createWorkbench(initialMode = 'intellij', restoredOutline = false, workspaceFolderCount = 1, restoredNative = [], settings = {}) {
  const contextValues = new Map([
    ['rocketbrain.workspaceMode', initialMode],
    ['isWorkspaceTrusted', true],
    ['workspaceFolderCount', workspaceFolderCount],
  ]);
  const kinds = new Map([
    ['workbench.view.extension.rocketbrain', 0],
    ['rocketbrain.project', 0],
    ['workbench.view.extension.rocketbrain-database', 0],
    ['workbench.view.extension.rocketbrain-java-tools', 0],
    ['workbench.view.extension.rocketbrain-maven-tools', 2],
    ['workbench.view.extension.rocketbrain-gradle-tools', 2],
    ['workbench.view.extension.rocketbrain-java-run', 1],
    ['workbench.view.extension.rocketbrain-java-debug', 1],
    ['workbench.view.extension.rocketbrain-java-documentation', 1],
    ['workbench.view.extension.rocketbrain-db-documentation', 1],
    ['workbench.view.extension.rocketbrain-git-log', 1],
    ['workbench.view.extension.rocketbrain-git-commit', 0],
    ['workbench.view.extension.rocketbrain-infrastructure', 0],
    ['workbench.view.explorer', 0], ['workbench.explorer.fileView', 0],
    ['workbench.view.extension.rocketbrain-database-files', settings.initialFilesLocation ?? 0],
    ['rocketbrain.dbFiles', settings.initialFilesLocation ?? 0],
    ['workbench.view.debug', settings.initialDebugLocation ?? 0],
    ['workbench.view.extension.rocketbrain-query-panel', 1], ['outline', restoredOutline ? 2 : 0],
    ['workbench.view.extension.rocketbrain-db-services-panel', 1], ['rocketbrain.results', 1],
    ['workbench.view.extension.rocketbrain-db-todo', 1], ['rocketbrain.todo.view', 1],
    ['workbench.view.extension.rocketbrain-db-notifications', 1], ['rocketbrain.db.notifications', 1],
    ['workbench.view.scm', 0], ['workbench.panel.output', 1], ['rocketbrain.java.runTool', 1], ['rocketbrain.java.testResults', 1],
    ['rocketbrain.java.debugTool', 1], ['rocketbrain.java.documentation', 1], ['rocketbrain.gitLog', 1], ['rocketbrain.gitCommit', 0], ['rocketbrain.bookmarks.view', 0],
    ['rocketbrain.java.servicesTool', 1], ['rocketbrain.java.findResults', 1],
    ['rocketbrain.dbServices', 1], ['rocketbrain.db.documentation', 1],
    ['workbench.panel.markers.view', 1], ['terminal', 1],
  ]);
  const visible = new Map(restoredOutline ? [[2, 'outline']] : restoredNative);
  const viewContainers = new Map([['outline', restoredOutline ? 'outline' : 'workbench.view.explorer'],
    ['rocketbrain.project', 'workbench.view.extension.rocketbrain'],
    ['rocketbrain.databases', 'workbench.view.extension.rocketbrain-database'],
    ['rocketbrain.java.runTool', 'workbench.view.extension.rocketbrain-java-run'],
    ['rocketbrain.java.documentation', 'workbench.view.extension.rocketbrain-java-documentation']]);
  viewContainers.set('rocketbrain.results', 'workbench.view.extension.rocketbrain-query-panel');
  viewContainers.set('rocketbrain.todo.view', 'workbench.view.extension.rocketbrain-db-todo');
  viewContainers.set('rocketbrain.db.notifications', 'workbench.view.extension.rocketbrain-db-notifications');
  viewContainers.set('rocketbrain.db.documentation', 'workbench.view.extension.rocketbrain-db-documentation');
  const viewExpanded = new Map([['workbench.explorer.fileView', true], ['rocketbrain.dbFiles', false],
    ['rocketbrain.project', !settings.projectTreeInitiallyUnrendered],
    ['rocketbrain.databases', !settings.databaseTreeInitiallyUnrendered]]);
  const staleVisibleContainers = new Map();
  const profileStorage = settings.profileStorage ?? new Map();
  if (settings.firstRun !== true && !profileStorage.has('rocketbrain.workbench.firstRunComplete.v1')) {
    profileStorage.set('rocketbrain.workbench.firstRunComplete.v1', 'true');
  }
  const lastVisible = new Map(visible);
  const locations = new Map([['workbench.parts.sidebar', 0], ['workbench.parts.panel', 1], ['workbench.parts.auxiliarybar', 2]]);
  const partsByLocation = new Map([...locations].map(([part, location]) => [location, part]));
  let activityBarVisible = false;
  let statusBarVisible = true;
  let panelPosition = 2;
  let sidebarPosition = settings.sidebarPosition ?? 0;
  let centered = false;
  const partSizes = new Map([
    ['workbench.parts.sidebar', { width: settings.initialSideBarWidth ?? 300, height: 800 }],
    ['workbench.parts.auxiliarybar', { width: 280, height: 800 }],
    ['workbench.parts.panel', { width: 900, height: 240 }],
  ]);
  let focusedPart;
  let focusedView;
  const windowListeners = new Map();
  const documentListeners = new Map();
  const moveCalls = [];
  const events = [];
  const menus = [];
  const menuListeners = new Set();
  const notifyMenu = id => { for (const listener of menuListeners) listener({ has: menu => menu === id }); };
  const nativeMenus = [
    { command: { id: 'workbench.action.files.openFolder' }, alt: { id: 'workbench.action.openWalkthrough' } },
    { command: { id: 'workbench.view.extensions' } },
    { command: { id: 'workbench.action.chat.open' } },
    { submenu: { id: 'MenubarHomeMenu' } },
    { submenu: { id: 'LayoutControlMenu' } },
  ];
  const nativeViewMenus = [
    { group: '3_sidebar', command: { id: 'workbench.view.explorer' } },
    { group: '4_auxbar', command: { id: 'workbench.view.extension.rocketbrain' } },
    { group: '5_panel', command: { id: 'workbench.panel.output' } },
    { group: '3_open', command: { id: 'workbench.action.openView' } },
  ];
  const providers = ['', '>', '?', 'view ', 'ext install ', 'mcpr ', '#', '@', ':'].map(prefix => ({ prefix }));
  const quickAccess = {
    getQuickAccessProvider(value) {
      return providers.slice(1).find(provider => value.startsWith(provider.prefix)) ?? providers[0];
    },
    getQuickAccessProviders: () => providers,
  };
  const menuRegistry = {
    onDidChangeMenu(listener) {
      menuListeners.add(listener);
      return { dispose() { menuListeners.delete(listener); } };
    },
    appendMenuItems(items) {
      menus.push(...items);
      for (const row of items) notifyMenu(row.id);
    },
    appendMenuItem(id, item) {
      const row = { id, item };
      menus.push(row);
      notifyMenu(id);
      return { dispose() {
        const index = menus.indexOf(row); if (index >= 0) menus.splice(index, 1);
        notifyMenu(id);
      } };
    },
    getMenuItems(menu) {
      const key = typeof menu === 'string' ? menu : menu?.id;
      const registered = menus.filter(row => (typeof row.id === 'string' ? row.id : row.id?.id) === key)
        .map(row => row.item);
      if (key === 'RocketbrainHomeAppearanceMenu') return registered.sort((a, b) =>
        String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
      if (key === 'RocketbrainHomeFileMenu' || key === 'RocketbrainHomeRecentMenu' ||
        key === 'RocketbrainHomeLocalHistoryMenu' || key === 'RocketbrainHomeExportMenu' ||
        key === 'RocketbrainHomeViewMenu' || key === 'RocketbrainHomeAppearanceMenu' ||
        key === 'RocketbrainHomeMainMenuPlacementMenu' ||
        key === 'RocketbrainHomeBidiDirectionMenu') return registered;
      if (key === 'view') return [...nativeMenus, ...nativeViewMenus,
        { submenu: 'appearance', title: 'Appearance' }, ...registered];
      if (key === 'appearance') return registered;
      if (key === 'file') return [...nativeMenus,
        { command: { id: 'workbench.action.files.newUntitledFile' } }, ...registered];
      if (key === 'main') return [...nativeMenus, { submenu: 'go', title: 'Go' },
        { submenu: { id: 'MenubarSelectionMenu' }, title: 'Selection' },
        { submenu: { id: 'MenubarTerminalMenu' }, title: 'Terminal' }, ...registered];
      return [...nativeMenus, ...registered];
    },
    getCommand(id) { return menus.find(row => row.item.command?.id === id)?.item.command; },
  };
  const registeredCommands = new Map();
  const commandRegistry = {
    registerCommand(id, handler) {
      if (id === 'workbench.action.openSettings' && this.getCommand(id)) {
        throw Error('Cannot register two commands with the same id: ' + id);
      }
      registeredCommands.set(id, { id, handler });
      return { dispose: () => registeredCommands.delete(id) };
    },
    getCommand(id) { return registeredCommands.get(id) ??
      (id === 'workbench.action.openSettings' ? undefined : { id }); },
    getCommands() {
      const commands = ['workbench.action.files.openFolder', ...exclusiveNativeCommands].map(id => this.getCommand(id)).filter(Boolean);
      return new Map([...commands.map(command => [command.id, command]),
        ...[...registeredCommands].filter(([id]) => id.startsWith('rocketbrain.quickList.open.'))]);
    },
  };
  let contextListener;
  let partListener;
  let zenListener;
  let zenModeActive = false;
  let viewListener;
  let containerListener;
  let Workbench;
  const showTool = id => {
    const location = kinds.get(id);
    const wasVisible = visible.has(location);
    const containerId = id === 'rocketbrain.dbFiles' ? 'workbench.view.extension.rocketbrain-database-files'
      : id === 'workbench.explorer.fileView' ? 'workbench.view.explorer'
        : viewContainers.get(id) ?? id;
    visible.set(location, containerId);
    lastVisible.set(location, containerId);
    if (!wasVisible) partListener({ partId: partsByLocation.get(location), visible: true });
  };
  class MockInputElement {}
  class MockButtonElement {}
  const document = {
    activeElement: null,
    addEventListener(name, listener) { documentListeners.set(name, listener); },
    removeEventListener(name) { documentListeners.delete(name); },
    defaultView: { innerWidth: 1440, innerHeight: 900, getComputedStyle: () => ({ visibility: 'visible' }),
      requestAnimationFrame(callback) { callback(); return 1; }, cancelAnimationFrame() {}, localStorage: {
      getItem: key => profileStorage.get(key) ?? null,
      setItem: (key, value) => profileStorage.set(key, value),
    }, BroadcastChannel: settings.BroadcastChannel, DOMParser: settings.DOMParser, Image: settings.Image,
      setTimeout(callback, delay) { return setTimeout(callback, delay); }, clearTimeout(id) { clearTimeout(id); },
      addEventListener(name, listener) { windowListeners.set(name, listener); },
      removeEventListener(name) { windowListeners.delete(name); } },
    createElement(tag) {
      const classes = new Set();
      const element = {
        ownerDocument: document,
        tag, className: '', classList: {
          add(name) { classes.add(name); },
          toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
          remove(name) { classes.delete(name); }, contains(name) { return classes.has(name); },
        },
        children: [], dataset: {}, style: {}, attributes: new Map(), listeners: new Map(), value: '', checked: false,
        get lastElementChild() { return this.children.at(-1); },
        get firstElementChild() { return this.children[0] ?? null; },
        append(...elements) { for (const element of elements) { element.parentElement = this; this.children.push(element); } },
        insertBefore(element, reference) {
          const index = reference ? this.children.indexOf(reference) : -1;
          element.parentElement = this;
          if (index < 0) this.children.push(element);
          else this.children.splice(index, 0, element);
        },
        replaceChildren(...elements) {
          for (const child of this.children) child.parentElement = undefined;
          this.children = [];
          this.append(...elements);
        },
        prepend(...elements) { for (const element of elements) { element.parentElement = this; this.children.unshift(element); } },
        setAttribute(name, value) { this.attributes.set(name, value); },
        getAttribute(name) { return this.attributes.get(name) ?? null; },
        removeAttribute(name) { this.attributes.delete(name); },
        querySelector(selector) {
          const classes = selector.replace(/^:scope\s*>\s*/, '').split('.').filter(Boolean);
          return this.children.find(child => classes.every(name => child.className.split(/\s+/).includes(name)));
        },
        querySelectorAll() { return []; },
        reportValidity() { return true; },
        getBoundingClientRect() { return { left: 8, top: 40, right: 42, bottom: 74,
          width: settings.workbenchWidth ?? 1440, height: 900 }; },
        contains(element) { return element === this || this.children.some(child => child.contains(element)); },
        closest(selector) {
          if (selector !== '.monaco-editor') return null;
          for (let node = this; node; node = node.parentElement)
            if (node.className.split(/\s+/).includes('monaco-editor')) return node;
          return null;
        },
        focus() { document.activeElement = this; },
        addEventListener(name, fn) { this.listeners.set(name, fn); },
        removeEventListener(name) { this.listeners.delete(name); },
        click() { this.listeners.get('click')?.(); },
        remove() {
          if (!this.parentElement) return;
          const index = this.parentElement.children.indexOf(this);
          if (index >= 0) this.parentElement.children.splice(index, 1);
          this.parentElement = undefined;
        },
      };
      if (settings.rejectRawHtml) Object.defineProperty(element, 'innerHTML', {
        set() { throw new TypeError('This document requires TrustedHTML assignment.'); },
      });
      if (tag === 'input') Object.setPrototypeOf(element, MockInputElement.prototype);
      if (tag === 'button') Object.setPrototypeOf(element, MockButtonElement.prototype);
      if (tag === 'canvas' && settings.canvas) Object.assign(element, settings.canvas);
      return element;
    },
  };
  const root = document.createElement('main');
  const parts = new Map(['titlebar', 'editor', 'statusbar', 'activitybar'].map(name => ['workbench.parts.' + name, document.createElement('div')]));
  parts.get('workbench.parts.editor').className = 'monaco-editor';
  for (const [name, location] of [['sidebar', 0], ['panel', 1], ['auxiliarybar', 2]]) {
    const host = document.createElement('div');
    const compositeTitle = document.createElement('div');
    compositeTitle.className = 'composite title';
    const titleLabel = document.createElement('div');
    titleLabel.className = 'title-label';
    compositeTitle.append(titleLabel);
    host.append(compositeTitle);
    const paneHeaders = [];
    const paneTitles = name === 'sidebar' ? settings.sidebarPaneTitles ?? [] :
      name === 'auxiliarybar' ? settings.auxiliaryPaneTitles ?? [] : [];
    for (const paneTitle of paneTitles) {
      const paneHeader = document.createElement('div');
      paneHeader.className = 'pane-header';
      paneHeader.classList.add('pane-header');
      const heading = document.createElement('h3');
      heading.className = 'title'; heading.textContent = paneTitle;
      paneHeader.append(heading);
      if (paneTitle === 'Database Explorer' && settings.databaseViewOptionsAction) {
        const actions = document.createElement('div');
        actions.className = 'actions'; actions.classList.add('actions');
        const viewOptions = document.createElement('button');
        viewOptions.setAttribute('aria-label', 'View Options');
        actions.append(viewOptions); paneHeader.append(actions);
      }
      host.append(paneHeader); paneHeaders.push(paneHeader);
    }
    host.querySelectorAll = selector => {
      if (selector === '.monaco-pane-view .pane-header') return paneHeaders;
      const id = visible.get(location);
      return id ? [{ id, getClientRects: () => [{}], getAttribute: () => null }] : [];
    };
    parts.set(`workbench.parts.${name}`, host);
  }
  const nativeProjectTreeContainer = document.createElement('div');
  parts.get('workbench.parts.sidebar').append(nativeProjectTreeContainer);
  const projectTreeNode = document.createElement('div');
  nativeProjectTreeContainer.append(projectTreeNode);
  const projectTree = {
    container: settings.projectTreeInitiallyUnrendered ? undefined : nativeProjectTreeContainer,
    visible: true, node: projectTreeNode,
    show(container) {
      const previous = projectTreeNode.parentElement;
      if (previous) previous.children.splice(previous.children.indexOf(projectTreeNode), 1);
      container.append(projectTreeNode);
      this.container = container;
      events.push(['tree-host', container.className]);
    },
    setVisibility(visible) { this.visible = visible; events.push(['tree-visible', visible]); },
    layout(height, width) { events.push(['tree-layout', height, width]); },
    focus() { events.push(['tree-focus']); },
  };
  const nativeDatabaseTreeContainer = document.createElement('div');
  parts.get('workbench.parts.sidebar').append(nativeDatabaseTreeContainer);
  const databaseTreeNode = document.createElement('div');
  nativeDatabaseTreeContainer.append(databaseTreeNode);
  const databaseTree = {
    container: settings.databaseTreeInitiallyUnrendered ? undefined : nativeDatabaseTreeContainer,
    visible: true, node: databaseTreeNode,
    show(container) {
      const previous = databaseTreeNode.parentElement;
      if (previous) previous.children.splice(previous.children.indexOf(databaseTreeNode), 1);
      container.append(databaseTreeNode);
      this.container = container;
      events.push(['database-tree-host', container.className]);
    },
    setVisibility(visible) { this.visible = visible; events.push(['database-tree-visible', visible]); },
    layout(height, width) { events.push(['database-tree-layout', height, width]); },
    focus() { events.push(['database-tree-focus']); },
  };
  const auxiliaryWindows = [];
  const auxiliaryWindowService = settings.auxiliaryWindowService ?? {
    async open(options) {
      if (settings.failAuxiliaryOpen?.(options)) throw new Error('Auxiliary window unavailable');
      const container = document.createElement('div');
      container.className = 'monaco-workbench rb-workbench';
      container.ownerDocument = { createElement() {
        throw new Error('Code OSS forbids creating elements in an auxiliary document');
      } };
      let beforeUnload, unload, layout;
      const auxiliaryWindowListeners = new Map();
      const auxiliary = {
        container, options, window: {
          document,
          focus() { events.push(['aux-focus']); },
          addEventListener(name, listener) { auxiliaryWindowListeners.set(name, listener); },
          removeEventListener(name, listener) {
            if (auxiliaryWindowListeners.get(name) === listener) auxiliaryWindowListeners.delete(name);
          },
          sendKey(event) { auxiliaryWindowListeners.get('keydown')?.(event); },
        },
        whenStylesHaveLoaded: Promise.resolve(),
        createState: () => ({ bounds: { x: 100, y: 100, width: 420, height: 600, ...options.bounds } }),
        onBeforeUnload(fn) { beforeUnload = fn; return { dispose() { beforeUnload = undefined; } }; },
        onDidLayout(fn) { layout = fn; return { dispose() { layout = undefined; } }; },
        onUnload(fn) { unload = fn; return { dispose() { unload = undefined; } }; },
        resize() { layout?.(); },
        dispose() { events.push(['aux-close']); beforeUnload?.({ veto() {} }); unload?.(); },
        closeByUser() {
          events.push(['aux-user-close']);
          let veto;
          beforeUnload?.({ veto(reason) { veto = reason; } });
          if (veto) { events.push(['aux-veto', veto]); return; }
          unload?.();
        },
      };
      auxiliaryWindows.push(auxiliary);
      events.push(['aux-open', options]);
      return auxiliary;
    },
  };
  const title = document.createElement('div');
  title.className = 'titlebar-container';
  parts.get('workbench.parts.titlebar').append(title);
  const left = document.createElement('div');
  left.className = 'titlebar-left';
  title.append(left);
  const statusItems = document.createElement('div');
  statusItems.className = 'left-items';
  parts.get('workbench.parts.statusbar').append(statusItems);
  const statusbarEntries = settings.statusbarEntries ?? [];
  const hiddenStatusbarEntries = settings.hiddenStatusbarEntries ?? new Set();
  const statusbarVisibilityListeners = new Set();
  const statusbarService = {
    getPart(container) {
      assert.equal(container, root);
      return { viewModel: { entries: statusbarEntries } };
    },
    isEntryVisible: id => !hiddenStatusbarEntries.has(id),
    updateEntryVisibility(id, visible) {
      if (visible) hiddenStatusbarEntries.delete(id);
      else hiddenStatusbarEntries.add(id);
      events.push(['statusbar-widget', id, visible]);
      for (const listener of statusbarVisibilityListeners) listener({ id, visible });
    },
    onDidChangeEntryVisibility(listener) {
      statusbarVisibilityListeners.add(listener);
      return { dispose() { statusbarVisibilityListeners.delete(listener); } };
    },
  };

  const decorate = () => {};
  class Store {
    constructor() { this.entries = new Set(); }
    add(entry) { if (entry) this.entries.add(entry); return entry; }
    delete(entry) { this.entries.delete(entry); entry?.dispose?.(); }
    dispose() { for (const item of [...this.entries]) this.delete(item); }
  }
  const historyIdentifier = Symbol();
  const explorerIdentifier = Symbol();
  const clipboardIdentifier = Symbol();
  const scmIdentifier = Symbol();
  const actionWidgetIdentifier = () => {};
  const actionWidgetService = settings.actionWidgetService ?? {
    isVisible: false, getFocusedElement: () => undefined, show() {},
  };
  const configurationIdentifier = () => {};
  const configurationService = settings.configurationService ?? {
    getValue: key => typeof key === 'object' && key?.resource
      ? settings.folderConfigurations?.[key.resource.path]
      : key === 'search' ? { mode: settings.searchMode } : undefined,
    keys: () => ({ default: [] }), inspect: () => ({}), async updateValue() {},
  };
  const extensionsIdentifier = Symbol();
  const galleryIdentifier = Symbol();
  const enablementIdentifier = Symbol();
  const fileDialogIdentifier = Symbol();
  const keybindingIdentifier = Symbol();
  const keybindingEditingIdentifier = Symbol();
  const trustIdentifier = () => {};
  const searchIdentifier = () => {};
  const statusbarIdentifier = () => {};
  const textFileIdentifier = () => {};
  const notificationIdentifier = () => {};
  const fileIdentifier = () => {};
  const nativeHostIdentifier = () => {};
  const editorIdentifier = () => {};
  const diffClass = settings.diffClass ?? class {};
  const contextIdentifier = () => {}, descriptorIdentifier = () => {}, viewsIdentifier = () => {};
  vm.runInNewContext(compiledRegistration(), {
    D: {
      false() { return { serialize: () => 'false', evaluate: () => false }; },
      equals(key, value) { return { key, value, serialize: () => `${key} == ${value}`,
        evaluate: context => context.getValue(key) === value }; },
      notEquals(key, value) { return { key, value, serialize: () => `${key} != ${value}`,
        evaluate: context => context.getValue(key) !== value }; },
      greater(key, value) { return { key, value, serialize: () => `${key} > ${value}`,
        evaluate: context => Number(context.getValue(key)) > value }; },
      and(...expressions) { return { expressions,
        serialize: () => expressions.map(expr => expr.serialize()).join(' && '),
        evaluate: context => expressions.every(expr => expr.evaluate(context)) }; },
    },
    P: Store,
    L: {
      file: path => ({ scheme: 'file', fsPath: path, path }),
      parse: value => ({ scheme: value.split(':')[0], path: value.replace(/^file:\/\//, ''),
        fsPath: value.replace(/^file:\/\//, ''), toString: () => value }),
      joinPath: (base, ...parts) => ({ ...base, path: [base.path, ...parts].join('/'),
        toString: () => [base.toString?.() || base.path, ...parts].join('/') }),
      from: value => ({ ...value, toString: () => `${value.scheme}://${value.authority}${value.path}` }),
    },
    F: {
      MenubarFileMenu: 'file', MenubarEditMenu: 'edit', MenubarHelpMenu: 'help', MenubarMainMenu: 'main',
      MenubarGoMenu: 'go', MenubarSelectionMenu: 'selection', MenubarTerminalMenu: 'terminal',
      MenubarDebugMenu: 'run',
      MenubarViewMenu: 'view', MenubarAppearanceMenu: 'appearance',
      EditorTitleContext: 'editor-title-context',
      SCMTitle: 'scm-title',
      for(identifier) { return { id: identifier }; },
    },
    De: menuRegistry,
    Dm: decorate,
    st(id, type, phase) {
      assert.equal(id, 'rocketbrain.desktop.workbench');
      assert.equal(phase, 3);
      Workbench = type;
    },
    rt: { AfterRestored: 3 },
    ye: decorate, ne: contextIdentifier, Ae: notificationIdentifier, Co: descriptorIdentifier,
    Tt: decorate, Ed: decorate, hi: viewsIdentifier,
    le: editorIdentifier, Dt: decorate, We: decorate, $o: decorate,
    ym: diffClass, Zx: historyIdentifier, Tl: explorerIdentifier, so: clipboardIdentifier, Tr: trustIdentifier,
    Ne: class {
      token = { isCancellationRequested: false };
      cancel() { this.token.isCancellationRequested = true; }
      dispose() {}
    },
    tt: decorate, he: { as(key) {
      if (key === 'workbench.registry.view') return { getView: id =>
        id === 'rocketbrain.project' ? { treeView: projectTree } :
          id === 'rocketbrain.databases' ? { treeView: databaseTree } : null };
      assert.equal(key, 'workbench.contributions.quickaccess'); return quickAccess;
    } },
    lm: { Quickaccess: 'workbench.contributions.quickaccess' }, Ke: commandRegistry,
    HTMLInputElement: MockInputElement,
    HTMLButtonElement: MockButtonElement,
    Hl: scmIdentifier,
    Xd: actionWidgetIdentifier,
    V: configurationIdentifier,
    bo: extensionsIdentifier,
    Wc: galleryIdentifier,
    Ba: enablementIdentifier,
    yn: fileDialogIdentifier,
    Fe: keybindingIdentifier,
    spo: keybindingEditingIdentifier,
    YR: decorate,
    gh: decorate,
    zf: searchIdentifier,
    mi: decorate,
    Es: statusbarIdentifier,
    _n: textFileIdentifier,
    Ce: fileIdentifier,
    pe: serviceId => {
      assert.equal(serviceId, 'nativeHostService');
      return nativeHostIdentifier;
    },
    URL,
  });
  // Code OSS registers this built-in after the workbench contribution loads.
  // The Rocketbrain redirect must not make registration look like a duplicate.
  commandRegistry.registerCommand('workbench.action.openSettings', () => undefined);
  const startupCommands = [...commandRegistry.getCommands().keys()];

  const updateContext = (key, value) => {
    if (key === 'rocketbrain.workspaceMode') settings.onModeContextChange?.(visible, value);
    contextValues.set(key, value);
    contextListener({ affectsSome: keys => keys.has(key) });
  };
  let instance;
  let openingOutlineViaFocus = false;
  const commands = { async executeCommand(id, ...args) {
    const command = commandRegistry.getCommand(id);
    if (!command) throw Error(`command '${id}' not found`);
    events.push(['command', id, ...args]);
    if (id === 'outline.focus') {
      openingOutlineViaFocus = true;
      try { return await instance.views.openView('outline'); }
      finally { openingOutlineViaFocus = false; }
    }
    if (id === 'workbench.action.moveSideBarLeft') sidebarPosition = 0;
    if (id === 'workbench.action.moveSideBarRight') sidebarPosition = 1;
    if (id === 'workbench.action.toggleFullScreen') root.classList.toggle('fullscreen', !root.classList.contains('fullscreen'));
    if (id === 'workbench.action.toggleZenMode') {
      zenModeActive = !zenModeActive;
      root.classList.toggle('fullscreen', zenModeActive);
      zenListener?.(zenModeActive);
    }
    if (id === 'rocketbrain.desktop.listRecentWorkingTreeChanges') return settings.externalChanges;
    if (settings.externalCommands?.[id]) return settings.externalCommands[id](...args);
    if (id.startsWith('rocketbrain.mode.')) {
      await commands.executeCommand('rocketbrain.desktop.captureCurrentLayout');
      updateContext('rocketbrain.workspaceMode', id.split('.').at(-1));
    }
    let accessorValid = true;
    const accessor = { get(service) {
      if (settings.expireCommandAccessorAfterDispatch && !accessorValid) {
        throw Error('Illegal state: service accessor is only valid during command invocation');
      }
      if (service === decorate) return commands;
      if (service === contextIdentifier) return instance.context;
      if (service === descriptorIdentifier) return instance.descriptors;
      if (service === viewsIdentifier) return instance.views;
      if (service === editorIdentifier) return { activeEditor: settings.activeEditor, activeTextEditorControl: settings.activeTextEditorControl };
      if (service === explorerIdentifier) return { getContext: () => settings.selectedFiles ?? [],
        refresh: async () => settings.refreshExplorer?.() };
      if (service === textFileIdentifier) return settings.textFileService ?? {files: {models: [], async resolve() {}}};
      if (service === notificationIdentifier) return settings.notificationService ?? {
        error: settings.onNotificationError ?? assert.fail,
        info: message => events.push(['info', message]), warn: message => events.push(['warn', message]) };
      if (service === clipboardIdentifier) return { async writeText(text) { events.push(['clipboard', text]); } };
      if (service === scmIdentifier) return settings.scm;
      if (service === actionWidgetIdentifier) return actionWidgetService;
      if (service === configurationIdentifier) return configurationService;
      if (service === extensionsIdentifier) return settings.extensionsService ?? {
        whenInitialized: Promise.resolve(), queryLocal: async () => [], queryGallery: async () => ({ firstPage: [] }),
        async install() {}, async setEnablement() {}, async updateRunningExtensions() {},
      };
      if (service === galleryIdentifier) return settings.galleryService ?? { isEnabled: () => false };
      if (service === enablementIdentifier) return settings.enablementService ?? {
        isEnabled: () => true, canChangeEnablement: () => false,
      };
      if (service === fileDialogIdentifier) return settings.fileDialogService ?? { showOpenDialog: async () => undefined };
      if (service === keybindingIdentifier) return settings.keybindingService ?? {
        getKeybindings: () => [], customKeybindingsCount: () => 0, resolveUserBinding: value => value ? [{ getUserSettingsLabel: () => value }] : [],
      };
      if (service === keybindingEditingIdentifier) return settings.keybindingEditingService ?? {
        async addKeybinding() {}, async editKeybinding() {}, async removeKeybinding() {}, async resetKeybinding() {},
      };
      assert.equal(service, historyIdentifier);
      return settings.history;
    } };
    const result = command.handler?.(accessor, ...args);
    if (settings.expireCommandAccessorAfterDispatch) accessorValid = false;
    return result;
  } };
  let picker;
  const quickInput = {
    async pick(items, options) {
      events.push(['pick', options.placeHolder, Array.from(items, item => item.label)]);
      settings.onPick?.(items, options);
      const chosenLabel = settings.picks?.shift() ?? settings.pick ?? 'Terminal';
      return items.find(item => item.label === chosenLabel);
    },
    createQuickPick() {
      let onAccept, onHide, onChangeValue;
      picker = {
        activeItems: [], selectedItems: [], value: '',
        hide() { onHide?.(); }, show() {}, dispose() {}, accept() { onAccept?.(); },
        changeValue(value) { this.value = value; onChangeValue?.(value); },
        onDidAccept(listener) { onAccept = listener; return { dispose() {} }; },
        onDidHide(listener) { onHide = listener; return { dispose() {} }; },
        onDidChangeValue(listener) { onChangeValue = listener; return { dispose() {} }; },
      };
      return picker;
    },
  };
  instance = new Workbench(
    {
      mainContainer: root,
      layout() {},
      getContainer: (_window, part) => parts.get(part),
      isVisible: part => part === 'workbench.parts.activitybar' ? activityBarVisible
        : part === 'workbench.parts.statusbar' ? statusBarVisible : visible.has(locations.get(part)),
      onDidChangePartVisibility(fn) { partListener = fn; },
      onDidChangeZenMode(fn) { zenListener = fn; return { dispose() { zenListener = undefined; } }; },
      setPartHidden(hidden, part) {
        const location = locations.get(part);
        events.push(['hidden', hidden, part]);
        if (part === 'workbench.parts.activitybar') activityBarVisible = !hidden;
        if (part === 'workbench.parts.statusbar') statusBarVisible = !hidden;
        if (hidden) visible.delete(location);
        else if (lastVisible.has(location)) visible.set(location, lastVisible.get(location));
        partListener({ partId: part, visible: !hidden });
      },
      isAuxiliaryBarMaximized: () => false,
      isMainEditorLayoutCentered: () => centered,
      centerMainEditorLayout(value) { centered = value; events.push(['centered', value]); },
      focusPart(part) { events.push(['focus-part', part]); },
      hasFocus: part => part === focusedPart,
      getSideBarPosition: () => sidebarPosition,
      resizePart(part, width, height) { events.push(['resize', part, width, height]); },
      getSize: part => partSizes.get(part) ?? { width: 300, height: 800 },
      setSize(part, size) { partSizes.set(part, { ...size }); events.push(['size', part, size.width, size.height]); },
      getPanelPosition: () => panelPosition,
      setPanelPosition(position) {
        panelPosition = position;
        events.push(['panel-position', position]);
      },
    },
    commands,
    {
      getContextKeyValue: key => contextValues.get(key),
      onDidChangeContext(fn) { contextListener = fn; },
      createKey(key, defaultValue) {
        contextValues.set(key, defaultValue);
        return {
          set(value) { contextValues.set(key, value); contextListener?.({ affectsSome: keys => keys.has(key) }); },
          reset() { this.set(defaultValue); },
          get: () => contextValues.get(key),
        };
      },
    },
    {
      getViewContainerById: id => kinds.has(id) ? { id } : null,
      getViewContainerByViewId: id => kinds.has(id) ? { id: viewContainers.get(id) ?? (id === 'rocketbrain.dbFiles'
        ? 'workbench.view.extension.rocketbrain-database-files'
        : id === 'workbench.explorer.fileView' ? 'workbench.view.explorer' : id) } : null,
      getDefaultContainerById: id => id === 'outline' ? { id: 'workbench.view.explorer' } : null,
      getViewContainerLocation: ({ id }) => kinds.get(id),
      moveViewContainerToLocation({ id }, location) {
        moveCalls.push(['container', id, location]);
        const previous = kinds.get(id);
        if (visible.get(previous) === id) visible.delete(previous);
        kinds.set(id, location);
        if (id === 'workbench.view.explorer') kinds.set('workbench.explorer.fileView', location);
        if (id === 'workbench.view.extension.rocketbrain-database-files') kinds.set('rocketbrain.dbFiles', location);
      },
      getViewDescriptorById: id => kinds.has(id) ? { id } : null,
      getViewLocationById: id => kinds.get(id),
      moveViewToLocation({ id }, location) {
        moveCalls.push(['view', id, location]);
        const previous = kinds.get(id);
        if (visible.get(previous) === id) visible.delete(previous);
        kinds.set(id, location);
        if (id === 'outline') viewContainers.set(id, location === 2 ? 'outline' : 'workbench.view.explorer');
      },
      moveViewsToContainer(descriptors, container, _visibility, reason) {
        for (const { id } of descriptors) {
          moveCalls.push(['view-container', id, container.id, reason]);
          const previous = kinds.get(id);
          if (visible.get(previous) === (viewContainers.get(id) ?? id)) visible.delete(previous);
          kinds.set(id, kinds.get(container.id));
          viewContainers.set(id, container.id);
        }
      },
    },
    {
      onDidChangeViewVisibility(fn) { viewListener = fn; },
      onDidChangeViewContainerVisibility(fn) { containerListener = fn; },
      async openViewContainer(id, focus) {
        events.push(['open-container', id]);
        await settings.beforeOpenViewContainer?.(id, focus);
        showTool(id);
        containerListener({ id, visible: true });
      },
      async openView(id) {
        events.push(['open-view', id]);
        if (id === 'workbench.view.search' && settings.searchView) return settings.searchView;
        if (id === 'outline' && settings.outlineDirectOpenFails && !openingOutlineViaFocus) return undefined;
        if (viewExpanded.has(id)) viewExpanded.set(id, true);
        if (id === 'rocketbrain.project') projectTree.container = nativeProjectTreeContainer;
        if (id === 'rocketbrain.databases') databaseTree.container = nativeDatabaseTreeContainer;
        showTool(id);
        viewListener({ id, visible: true });
        return viewExpanded.has(id) ? {
          id, isBodyVisible: () => viewExpanded.get(id),
          setExpanded(expanded) { viewExpanded.set(id, expanded); events.push(['expanded', id, expanded]); return true; },
        } : { id };
      },
      getViewWithId(id) {
        return viewExpanded.has(id) ? {
          id, isBodyVisible: () => viewExpanded.get(id),
          setExpanded(expanded) { viewExpanded.set(id, expanded); events.push(['expanded', id, expanded]); return true; },
        } : null;
      },
      closeViewContainer(id) {
        events.push(['close-container', id]);
        const location = kinds.get(id);
        if (visible.get(location) === id) {
          visible.delete(location);
          partListener({ partId: partsByLocation.get(location), visible: false });
        }
        containerListener({ id, visible: false });
      },
      closeView(id) {
        events.push(['close-view', id]);
        const location = kinds.get(id);
        if (visible.get(location) === id) {
          visible.delete(location);
          partListener({ partId: partsByLocation.get(location), visible: false });
        }
        viewListener({ id, visible: false });
      },
      isViewVisible: id => viewExpanded.has(id)
        ? visible.get(kinds.get(id)) === (id === 'rocketbrain.project'
          ? 'workbench.view.extension.rocketbrain' : 'workbench.view.explorer') && viewExpanded.get(id)
        : visible.get(kinds.get(id)) === (viewContainers.get(id) ?? id),
      isViewContainerVisible: id => visible.get(kinds.get(id)) === id,
      getFocusedView: () => focusedView ? { id: focusedView } : null,
      getVisibleViewContainer(location) {
        const id = staleVisibleContainers.get(location) ?? visible.get(location);
        return id ? { id } : null;
      },
    },
    { async whenInstalledExtensionsRegistered() {}, async activateByEvent(event) { events.push(['activate', event]); } },
    settings.notificationService ?? { error: settings.onNotificationError ?? assert.fail,
      info: message => events.push(['info', message]), warn: message => events.push(['warn', message]) },
    quickInput,
    { getEditors: () => settings.editors ?? [], activeEditor: settings.activeEditor, activeEditorPane: settings.activeEditorPane,
      activeTextEditorControl: settings.activeTextEditorControl,
      onDidActiveEditorChange: settings.onDidActiveEditorChange ?? (() => ({ dispose() {} })),
      async openEditor(...args) { events.push(['open-editor', ...args]); } },
    { getGroup: settings.getGroup ?? (() => undefined) },
    { isInsideWorkspace: settings.isInsideWorkspace ?? (() => true),
      getWorkspace: () => ({ folders: settings.workspaceFolders ?? [] }),
      onDidChangeWorkspaceFolders: () => ({ dispose() {} }) },
    { lastFocusedList: { getFocus: () => settings.focusedRows ?? [] } },
    settings.workspacesService ?? { getRecentlyOpened: async () => ({ workspaces: settings.recentProjects ?? [], files: [] }),
      onDidChangeRecentlyOpened: () => ({ dispose() {} }) },
    settings.trustService ?? {
      async setUrisTrust(uris, trusted) { events.push(['set-trust', uris[0]?.fsPath, trusted]); },
      async getUriTrustInfo(uri) { return { uri, trusted: false }; },
    },
    auxiliaryWindowService,
    configurationService,
    actionWidgetService,
    settings.webviewService,
    settings.searchService ?? { async textSearch() { return { results: [], limitHit: false }; } },
    settings.hostService ?? { async openWindow(openables, options) { events.push(['open-window', openables, options]); },
      onDidChangeFocus: () => ({ dispose() {} }) },
    statusbarService,
    settings.textFileService ?? { files: { models: [], onDidResolve: () => ({ dispose() {} }),
      onDidChangeDirty: () => ({ dispose() {} }), onDidSave: () => ({ dispose() {} }),
      onDidRevert: () => ({ dispose() {} }), onDidRemove: () => ({ dispose() {} }),
      onDidSaveError: () => ({ dispose() {} }) } },
    settings.fileService ?? { onDidFilesChange: () => ({ dispose() {} }) },
    settings.nativeHostService ?? { windowId: settings.windowId ?? 1,
      async getWindows() { return []; },
      async focusWindow(options) { events.push(['focus-window', options.targetWindowId]); } },
  );

  const header = title.querySelector('.rb-workbench-header');
  const rail = parts.get('workbench.parts.activitybar').querySelector('.rb-workbench-tool-rail');
  const [javaTools, databaseTools, more, javaBottomTools] = rail.children;
  const javaRightTools = root.querySelector('.rb-workbench-right-tools');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => [...descendants(rail), ...descendants(javaRightTools), ...descendants(header)]
    .find(element => element.attributes.get('aria-label') === label);
  return { button, events, menus, kinds, viewContainers, moveCalls, root, updateContext,
    openMenu: id => menuRegistry.getMenuItems({ id }),
    dispose: () => instance.dispose(),
    openView: id => instance.views.openView(id),
    contextValue: key => contextValues.get(key), rail, header, viewExpanded,
    projectTree, nativeProjectTreeContainer, databaseTree, nativeDatabaseTreeContainer, auxiliaryWindows,
    javaTools, javaBottomTools, javaRightTools, databaseTools, statusItems,
    statusbarService, statusbarEntries,
    homeSidebar: parts.get('workbench.parts.sidebar').querySelector('.rb-home-sidebar'),
    homeEditor: parts.get('workbench.parts.editor').querySelector('.rb-home-editor'),
    databaseHomeEditor: parts.get('workbench.parts.editor').querySelector('.rb-database-home-editor'),
    get firstRun() { return root.querySelector('.rb-first-run-backdrop'); },
    get activeElement() { return document.activeElement; },
    profileStorage, partSizes,
    toolHeader: name => parts.get(`workbench.parts.${name}`).querySelector(':scope > .composite.title'),
    get activityBarVisible() { return activityBarVisible; },
    get centered() { return centered; },
    setStaleVisibleContainer(location, id) { staleVisibleContainers.set(location, id); },
    activateNativeExplorer() {
      showTool('workbench.view.explorer');
      containerListener({ id: 'workbench.view.explorer', visible: true });
    },
    hidePart(part) { visible.delete(locations.get(part)); partListener({ partId: part, visible: false }); },
    commands, commandRegistry, menuRegistry, quickAccess, startupCommands, visible, windowListeners, documentListeners,
    part: id => parts.get(id),
    get sidebarPosition() { return sidebarPosition; },
    get picker() { return picker; },
    focus(part, view) {
      focusedPart = part;
      focusedView = view;
      root.listeners.get('focusin')({ target: parts.get(part) });
    } };
}

function fileConflictFixture() {
  const listeners = new Map();
  const on = name => callback => {
    listeners.set(name, callback);
    return { dispose() { if (listeners.get(name) === callback) listeners.delete(name); } };
  };
  const emit = (name, value) => listeners.get(name)?.(value);
  const resource = { scheme: 'file', authority: '', path: '/project/src/Worker.java', fsPath: 'C:\\project\\src\\Worker.java',
    query: '', toString: () => 'file:///project/src/Worker.java' };
  let disk = 'base';
  let diskExists = true;
  let readFails = false;
  let writeFails = false;
  let mtime = 1;
  let buffer = 'base';
  let version = 1;
  let dirty = false;
  const writes = [];
  const model = {
    resource, isResolved: () => true, isDirty: () => dirty,
    textEditorModel: { getValue: () => buffer, getVersionId: () => version },
    createSnapshot() { const value = buffer; return { read() { const chunk = this.done ? null : value; this.done = true; return chunk; } }; },
    async revert() {
      if (!diskExists) throw Error('The disk file is missing');
      buffer = disk; version++; dirty = false; emit('revert', model); emit('dirty', model);
    },
  };
  const textFileService = {
    files: { models: [model], get: target => target.toString() === resource.toString() ? model : undefined,
      onDidResolve: on('resolve'), onDidChangeDirty: on('dirty'), onDidSave: on('save'),
      onDidRevert: on('revert'), onDidRemove: on('remove'), onDidSaveError: on('save-error') },
    async read() {
      if (readFails || !diskExists) throw Error('Cannot read disk');
      return { value: disk, mtime, etag: `etag-${mtime}` };
    },
    async write(_resource, snapshot, options) {
      writes.push(options);
      if (writeFails) throw Error('Permission denied');
      if (diskExists && (options?.mtime !== mtime || options?.etag !== `etag-${mtime}`)) throw Error('Disk changed during write');
      if (!diskExists && options) throw Error('File appeared during write');
      let value = '', part;
      while ((part = snapshot.read()) !== null) value += part;
      disk = value; diskExists = true; mtime++;
    },
  };
  const fileService = { onDidFilesChange: on('files'), async exists() { return diskExists; } };
  const hostService = { onDidChangeFocus: on('focus') };
  const workbench = createWorkbench('intellij', false, 1, [], { textFileService, fileService, hostService,
    activeEditor: { resource } });
  const dialog = () => workbench.root.querySelector('.rb-file-cache-conflict-backdrop')?.children[0];
  const button = label => dialog()?.children.at(-1).children.find(item => item.textContent === label);
  return {
    workbench, resource, model, dialog, button, writes,
    edit(value) { buffer = value; version++; dirty = true; emit('dirty', model); },
    external(value) { disk = value; mtime++; emit('files', { contains: target => target.toString() === resource.toString() }); },
    setDisk(value) { disk = value; mtime++; },
    removeDisk() { diskExists = false; emit('files', { contains: () => true }); },
    failRead(value) { readFails = value; emit('files', { contains: () => true }); },
    failWrite(value) { writeFails = value; },
    focus() { emit('focus', true); },
    saveError() { emit('save-error', model); },
    buffer: () => buffer, disk: () => disk, dirty: () => dirty,
  };
}

test('IDEA dirty buffer and external file change open File Cache Conflict; Cancel preserves both versions', async () => {
  const fixture = fileConflictFixture();
  fixture.edit('memory'); fixture.external('filesystem');
  await flush();
  assert.equal(fixture.dialog()?.attributes.get('aria-label'), 'File Cache Conflict');
  assert.deepEqual(fixture.dialog().children.at(-1).children.map(child => child.textContent),
    ['Load FS Changes', 'Keep Memory Changes', 'Show Difference', 'Cancel']);
  fixture.button('Cancel').click();
  assert.equal(fixture.dialog(), undefined);
  assert.equal(fixture.buffer(), 'memory'); assert.equal(fixture.disk(), 'filesystem');
  assert.equal(fixture.dirty(), true);

  const escape = fileConflictFixture();
  escape.edit('memory'); escape.external('filesystem'); await flush();
  escape.dialog().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(escape.dialog(), undefined);
  assert.equal(escape.buffer(), 'memory'); assert.equal(escape.disk(), 'filesystem');
});

test('IDEA File Cache Conflict loads disk or saves memory with disk stat guard', async () => {
  const load = fileConflictFixture();
  load.edit('memory'); load.external('filesystem'); await flush();
  load.button('Load FS Changes').click(); await flush();
  assert.equal(load.buffer(), 'filesystem'); assert.equal(load.dirty(), false);
  assert.equal(load.disk(), 'filesystem'); assert.equal(load.dialog(), undefined);

  const keep = fileConflictFixture();
  keep.edit('memory'); keep.external('filesystem'); await flush();
  keep.button('Keep Memory Changes').click(); await flush();
  assert.equal(keep.disk(), 'memory'); assert.equal(keep.buffer(), 'memory');
  assert.equal(keep.dirty(), false); assert.equal(keep.dialog(), undefined);
  assert.deepEqual(keep.writes.map(row => ({ mtime: row.mtime, etag: row.etag })), [{ mtime: 2, etag: 'etag-2' }]);
});

test('IDEA File Cache Conflict Show Difference opens disk-left memory-right without saving', async () => {
  const fixture = fileConflictFixture();
  fixture.edit('memory'); fixture.external('filesystem'); await flush();
  fixture.button('Show Difference').click(); await flush();
  const opened = fixture.workbench.events.find(event => event[0] === 'open-editor' && event[1]?.original?.resource?.scheme === 'conflictResolution');
  assert.ok(opened);
  assert.equal(opened[1].modified.resource, fixture.resource);
  assert.equal(JSON.parse(opened[1].original.resource.query).scheme, 'file');
  assert.equal(fixture.disk(), 'filesystem'); assert.equal(fixture.buffer(), 'memory');
  assert.equal(fixture.dirty(), true);
});

test('IDEA File Cache Conflict rejects a second disk change and handles missing or unreadable file', async () => {
  const stale = fileConflictFixture();
  stale.edit('memory'); stale.external('first'); await flush();
  stale.external('second');
  stale.button('Keep Memory Changes').click(); await flush();
  assert.equal(stale.disk(), 'second'); assert.equal(stale.buffer(), 'memory');
  assert.equal(stale.writes.length, 0);
  assert.match(stale.dialog().children[3].textContent, /changed again/);

  const missing = fileConflictFixture();
  missing.edit('memory'); missing.removeDisk(); await flush();
  assert.equal(missing.dialog()?.attributes.get('aria-label'), 'File Cache Conflict');
  assert.equal(missing.button('Load FS Changes').disabled, true);
  missing.button('Keep Memory Changes').click(); await flush();
  assert.equal(missing.disk(), 'memory'); assert.equal(missing.dirty(), false);

  const unreadable = fileConflictFixture();
  unreadable.edit('memory'); unreadable.failRead(true); await flush();
  assert.equal(unreadable.button('Keep Memory Changes').disabled, true);
  assert.equal(unreadable.writes.length, 0);

  const denied = fileConflictFixture();
  denied.edit('memory'); denied.external('filesystem'); await flush();
  denied.failWrite(true); denied.button('Keep Memory Changes').click(); await flush();
  assert.equal(denied.disk(), 'filesystem'); assert.equal(denied.buffer(), 'memory');
  assert.equal(denied.dirty(), true);
  assert.match(denied.dialog().children[3].textContent, /Permission denied/);
});

test('IDEA File Cache Conflict rechecks on window focus and save error, but ignores unchanged disk', async () => {
  const focus = fileConflictFixture();
  focus.edit('memory'); focus.setDisk('filesystem'); focus.focus(); await flush();
  assert.equal(focus.dialog()?.attributes.get('aria-label'), 'File Cache Conflict');
  focus.button('Cancel').click();

  const save = fileConflictFixture();
  save.edit('memory'); save.setDisk('filesystem'); save.saveError(); await flush();
  assert.equal(save.dialog()?.attributes.get('aria-label'), 'File Cache Conflict');

  const unchanged = fileConflictFixture();
  unchanged.edit('memory'); unchanged.external('base'); await flush();
  assert.equal(unchanged.dialog(), undefined);
  assert.equal(unchanged.buffer(), 'memory'); assert.equal(unchanged.dirty(), true);
});

test('IDEA File Cache Conflict rejects a stale editor buffer before either version is written', async () => {
  const fixture = fileConflictFixture();
  fixture.edit('first edit'); fixture.external('filesystem'); await flush();
  fixture.edit('second edit');
  fixture.button('Keep Memory Changes').click(); await flush();
  assert.equal(fixture.disk(), 'filesystem'); assert.equal(fixture.buffer(), 'second edit');
  assert.equal(fixture.writes.length, 0);
  assert.match(fixture.dialog().children[3].textContent, /editor changed/);
});

test('IDEA Navigation Bar defaults to the status bar and View placement changes the real path bar', async () => {
  const profileStorage = new Map();
  const folder = { name: 'demo', uri: { scheme: 'file', authority: '', path: '/workspace/demo' } };
  const resource = { scheme: 'file', authority: '', path: '/workspace/demo/src/Hello.java' };
  const settings = { profileStorage, workspaceFolders: [folder], activeEditor: { resource } };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  const bar = workbench.statusItems.children[0];
  assert.equal(bar.attributes.get('aria-label'), 'Navigation Bar');
  assert.deepEqual(bar.children.filter(child => child.tag === 'button').map(child => child.textContent),
    ['demo', 'src', 'Hello.java']);
  assert.equal(workbench.contextValue('rocketbrain.navigationBarPlacement'), 'status');
  const appearance = workbench.menuRegistry.getMenuItems('appearance');
  assert.ok(appearance.some(item => item.title === 'Navigation Bar' && item.submenu?.id ===
    'RocketbrainNavigationBarPlacementMenu'));
  const choices = workbench.menuRegistry.getMenuItems({ id: 'RocketbrainNavigationBarPlacementMenu' });
  assert.deepEqual(choices.filter(item => ['rocketbrain.desktop.navigationBar.top',
    'rocketbrain.desktop.navigationBar.status', 'rocketbrain.desktop.navigationBar.hidden'].includes(item.command?.id))
    .map(item => item.command.title),
    ['Top', 'In Status Bar', "Don't show"]);
  assert.equal(choices.find(item => item.command?.id === 'rocketbrain.desktop.navigationBar.toggleShowMembers')
    .command.title, 'Show Members');
  assert.equal(choices.find(item => item.command?.id === 'rocketbrain.desktop.navigationBar.toggleShowMembers')
    .command.toggled.serialize(), 'rocketbrain.navigationBarShowMembers == true');
  assert.equal(choices.find(item => item.command?.id === 'rocketbrain.desktop.navigationBar.status')
    .command.toggled.serialize(), 'rocketbrain.navigationBarPlacement == status');
  assert.equal(appearance.some(item => item.command?.id === 'breadcrumbs.toggle'), false);

  await workbench.commands.executeCommand('rocketbrain.desktop.navigationBar.top');
  assert.equal(workbench.part('workbench.parts.titlebar').children[0].children.at(-1), bar);
  assert.equal(workbench.root.classList.contains('rb-navigation-top'), true);
  assert.equal(bar.hidden, false);
  await workbench.commands.executeCommand('rocketbrain.desktop.showMainMenuAbove');
  assert.equal(workbench.root.classList.contains('rb-main-menu-above'), true);
  assert.equal(workbench.root.classList.contains('rb-navigation-top'), true);
  await workbench.commands.executeCommand('rocketbrain.desktop.navigationBar.hidden');
  assert.equal(bar.hidden, true);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.focusNavigationBar'), false);
  assert.equal(workbench.root.classList.contains('rb-navigation-top'), false);
  assert.equal(workbench.events.some(event => event[1] === 'breadcrumbs.toggle'), false);
  assert.equal(profileStorage.get('rocketbrain.workbench.navigationBarPlacement.v1'), 'hidden');
  const reopened = createWorkbench('intellij', false, 1, [], settings);
  assert.equal(reopened.contextValue('rocketbrain.navigationBarPlacement'), 'hidden');
  assert.equal(reopened.statusItems.children[0].hidden, true);
  await reopened.commands.executeCommand('rocketbrain.desktop.navigationBar.status');
  assert.equal(reopened.statusItems.children[0].hidden, false);
  reopened.updateContext('rocketbrain.workspaceMode', 'datagrip');
  assert.equal(reopened.statusItems.children[0].hidden, true);
});

test('View Appearance Status Bar Widgets toggles live native entries and reflects external changes', async () => {
  const hiddenStatusbarEntries = new Set(['encoding']);
  const statusbarEntries = [
    { id: 'scm.branch', name: 'Git Branch' },
    { id: 'encoding', name: 'File Encoding' },
    { id: 'encoding', name: 'File Encoding' },
  ];
  const settings = { statusbarEntries, hiddenStatusbarEntries };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  const appearance = workbench.menuRegistry.getMenuItems('appearance');
  const statusBar = appearance.find(item => item.command?.title === 'Status Bar');
  const widgets = appearance.find(item => item.title === 'Status Bar Widgets');
  assert.equal(widgets.submenu.id, 'RocketbrainStatusBarWidgetsMenu');
  assert.equal(widgets.order > statusBar.order, true);
  const submenu = () => workbench.menuRegistry.getMenuItems(widgets.submenu);
  const initial = submenu();
  assert.deepEqual(Array.from(initial, item => item.command.title), ['Git Branch', 'File Encoding']);
  assert.equal(workbench.contextValue('rocketbrain.statusBarWidget.1'), true);
  assert.equal(workbench.contextValue('rocketbrain.statusBarWidget.2'), false);
  assert.equal(initial[0].command.toggled.serialize(), 'rocketbrain.statusBarWidget.1 == true');

  await workbench.commands.executeCommand(initial[0].command.id);
  assert.equal(hiddenStatusbarEntries.has('scm.branch'), true);
  assert.equal(workbench.contextValue('rocketbrain.statusBarWidget.1'), false);
  workbench.statusbarService.updateEntryVisibility('encoding', true);
  assert.equal(workbench.contextValue('rocketbrain.statusBarWidget.2'), true);
  statusbarEntries.push({ id: 'editor.indent', name: 'Indentation' });
  assert.deepEqual(Array.from(submenu(), item => item.command.title), ['Git Branch', 'File Encoding', 'Indentation']);
  statusbarEntries.splice(1, 2);
  assert.deepEqual(Array.from(submenu(), item => item.command.title), ['Git Branch', 'Indentation']);

  const reopened = createWorkbench('intellij', false, 1, [], settings);
  const restored = reopened.menuRegistry.getMenuItems(widgets.submenu);
  assert.deepEqual(Array.from(restored, item => item.command.title), ['Git Branch', 'Indentation']);
  assert.equal(reopened.contextValue('rocketbrain.statusBarWidget.1'), false);
  const database = createWorkbench('datagrip', false, 1, [], settings);
  const databaseWidgets = database.menuRegistry.getMenuItems('appearance')
    .find(item => item.title === 'Status Bar Widgets');
  assert.deepEqual(Array.from(database.menuRegistry.getMenuItems(databaseWidgets.submenu),
    item => item.command.title), ['Git Branch', 'Indentation']);
});

test('empty Java Home hides default Problems counts until View explicitly enables them', async () => {
  const profileStorage = new Map();
  const statusbarEntries = [{ id: 'status.problems', name: 'Problems' }];
  const settings = { profileStorage, statusbarEntries, hiddenStatusbarEntries: new Set() };
  const workbench = createWorkbench('intellij', false, 0, [], settings);
  const widgets = workbench.menuRegistry.getMenuItems('appearance')
    .find(item => item.title === 'Status Bar Widgets');
  const problemItem = () => workbench.menuRegistry.getMenuItems(widgets.submenu)
    .find(item => item.command?.title === 'Problems');
  assert.ok(problemItem());
  assert.equal(workbench.root.classList.contains('rb-home-default-layout'), true);
  assert.equal(workbench.contextValue('rocketbrain.statusBarWidget.1'), false);
  assert.equal(workbench.statusbarService.isEntryVisible('status.problems'), true,
    'Home presentation does not mutate the native visibility preference');

  await workbench.commands.executeCommand(problemItem().command.id);
  assert.equal(workbench.root.classList.contains('rb-home-show-problems'), true);
  assert.equal(workbench.contextValue('rocketbrain.statusBarWidget.1'), true);
  assert.equal(profileStorage.get('rocketbrain.workbench.homeProblemsVisible'), 'true');
  workbench.updateContext('workspaceFolderCount', 1);
  assert.equal(workbench.root.classList.contains('rb-home-default-layout'), false);
  assert.equal(workbench.statusbarService.isEntryVisible('status.problems'), true,
    'Home View selection leaves the project Problems preference intact');

  workbench.updateContext('workspaceFolderCount', 0);
  problemItem();
  await workbench.commands.executeCommand(problemItem().command.id);
  assert.equal(workbench.root.classList.contains('rb-home-show-problems'), false);
  assert.equal(workbench.statusbarService.isEntryVisible('status.problems'), true);
  assert.equal(profileStorage.get('rocketbrain.workbench.homeProblemsVisible'), 'false');
  const reopened = createWorkbench('intellij', false, 0, [], settings);
  assert.equal(reopened.root.classList.contains('rb-home-show-problems'), false);
  const database = createWorkbench('datagrip', false, 0, [], settings);
  assert.equal(database.root.classList.contains('rb-home-default-layout'), false);
  assert.equal(database.statusbarService.isEntryVisible('status.problems'), true);
});

test('IDEA Navigation Bar focuses with Alt+Home command and navigates project, folder, file and active symbol', async () => {
  const folder = { name: 'demo', uri: { scheme: 'file', authority: '', path: '/workspace/demo' } };
  const resource = { scheme: 'file', authority: '', path: '/workspace/demo/src/Hello.java' };
  const editorCalls = [];
  let cursorListener;
  const editor = {
    getModel: () => ({ uri: resource }), getPosition: () => ({ lineNumber: 5, column: 5 }),
    onDidChangeCursorPosition(fn) { cursorListener = fn; return { dispose() { cursorListener = undefined; } }; },
    onDidChangeModel() { return { dispose() {} }; },
    setPosition(position) { editorCalls.push(['position', position]); },
    revealPositionInCenter(position) { editorCalls.push(['reveal', position]); },
    focus() { editorCalls.push(['focus']); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], {
    workspaceFolders: [folder], activeEditor: { resource }, activeTextEditorControl: editor,
    externalCommands: { 'vscode.executeDocumentSymbolProvider': () => [{
      name: 'Hello', range: { start: { line: 0, character: 0 }, end: { line: 20, character: 0 } },
      children: [{ name: 'run', range: { start: { line: 3, character: 0 }, end: { line: 8, character: 0 } },
        selectionRange: { start: { line: 3, character: 6 } } }],
    }] },
  });
  await flush();
  const bar = workbench.statusItems.children[0];
  const buttons = () => bar.children.filter(child => child.tag === 'button');
  assert.deepEqual(buttons().map(button => button.textContent), ['demo', 'src', 'Hello.java', 'Hello', 'run']);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.focusNavigationBar'), true);
  assert.equal(workbench.activeElement, buttons()[0]);
  bar.listeners.get('keydown')({ key: 'ArrowRight', preventDefault() {} });
  assert.equal(workbench.activeElement, buttons()[1]);
  buttons()[0].click(); await flush();
  assert.ok(workbench.events.some(event => event[0] === 'command' &&
    event[1] === 'rocketbrain.project.revealUri' && event[2].path === '/workspace/demo'));
  buttons()[1].click(); await flush();
  assert.ok(workbench.events.some(event => event[0] === 'command' &&
    event[1] === 'rocketbrain.project.revealUri' && event[2].path === '/workspace/demo/src'));
  buttons()[2].click(); await flush();
  assert.ok(workbench.events.some(event => event[0] === 'open-editor' && event[1].resource === resource));
  buttons()[4].click(); await flush();
  assert.equal(editorCalls[0][0], 'position');
  assert.equal(editorCalls[0][1].lineNumber, 4);
  assert.equal(editorCalls[0][1].column, 7);
  cursorListener(); await flush();
  assert.equal(buttons().at(-1).textContent, 'run');
});

test('IDEA Navigation Bar Show Members toggles field and method segments and survives a new window', async () => {
  const profileStorage = new Map();
  const folder = { name: 'demo', uri: { scheme: 'file', authority: '', path: '/workspace/demo' } };
  const resource = { scheme: 'file', authority: '', path: '/workspace/demo/src/Hello.java' };
  let caret = { lineNumber: 5, column: 3 };
  let cursorListener;
  const editor = { getModel: () => ({ uri: resource }), getPosition: () => caret,
    onDidChangeCursorPosition(fn) { cursorListener = fn; return { dispose() { cursorListener = undefined; } }; },
    onDidChangeModel: () => ({ dispose() {} }), focus() {} };
  const symbols = [{ name: 'Hello', kind: 4,
    range: { start: { line: 0, character: 0 }, end: { line: 20, character: 0 } },
    children: [{ name: 'run', kind: 5,
      range: { start: { line: 3, character: 0 }, end: { line: 8, character: 0 } } },
    { name: 'count', kind: 7,
      range: { start: { line: 10, character: 0 }, end: { line: 10, character: 12 } } }] }];
  const settings = { profileStorage, workspaceFolders: [folder], activeEditor: { resource },
    activeTextEditorControl: editor,
    externalCommands: { 'vscode.executeDocumentSymbolProvider': () => symbols } };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  const bar = workbench.statusItems.children[0];
  const labels = () => bar.children.filter(child => child.tag === 'button').map(child => child.textContent);
  await flush();
  assert.deepEqual(labels(), ['demo', 'src', 'Hello.java', 'Hello', 'run']);
  assert.equal(workbench.contextValue('rocketbrain.navigationBarShowMembers'), true);
  await workbench.commands.executeCommand('rocketbrain.desktop.navigationBar.toggleShowMembers');
  await flush();
  assert.deepEqual(labels(), ['demo', 'src', 'Hello.java', 'Hello']);
  assert.equal(profileStorage.get('rocketbrain.workbench.navigationBarShowMembers.v1'), 'false');
  caret = { lineNumber: 11, column: 3 }; cursorListener(); await flush();
  assert.deepEqual(labels(), ['demo', 'src', 'Hello.java', 'Hello']);
  const reopened = createWorkbench('intellij', false, 1, [], settings);
  await flush();
  const reopenedBar = reopened.statusItems.children[0];
  const reopenedLabels = () => reopenedBar.children.filter(child => child.tag === 'button').map(child => child.textContent);
  assert.equal(reopened.contextValue('rocketbrain.navigationBarShowMembers'), false);
  assert.deepEqual(reopenedLabels(), ['demo', 'src', 'Hello.java', 'Hello']);
  await reopened.commands.executeCommand('rocketbrain.desktop.navigationBar.toggleShowMembers');
  await flush();
  assert.deepEqual(reopenedLabels(), ['demo', 'src', 'Hello.java', 'Hello', 'count']);
  assert.equal(profileStorage.get('rocketbrain.workbench.navigationBarShowMembers.v1'), 'true');
});

function layoutDialog(root) {
  const overlay = root.children.find(child => child.className === 'rb-dialog-backdrop');
  assert.ok(overlay, 'The layout action should open a workbench dialog.');
  const dialog = overlay.children[0];
  const form = dialog.children.find(child => child.className === 'rb-dialog-form');
  const input = form.children.find(child => child.tag === 'label')?.children.find(child => child.tag === 'input');
  const action = id => form.children.at(-1).children.find(child => child.dataset.action === id);
  return { overlay, dialog, input, action };
}

async function completeSyntheticClone(workbench) {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const homeClone = descendants(workbench.homeSidebar).find(element => element.attributes.get('aria-label') === 'Clone Repository');
  homeClone.click();
  await flush();
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  assert.ok(dialog);
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  field('URL').value = 'https://example.invalid/sample.git';
  field('URL').listeners.get('input')();
  field('Clone into').value = 'C:\\Projects\\sample';
  field('Clone into').listeners.get('input')();
  assert.equal(action('Clone').disabled, false);
  action('Clone').click();
  await flush();
  await flush();
  assert.ok(action('Yes'), 'Clone success asks whether to create a project');
  action('Yes').click();
  assert.ok(action('Trust Project'), 'Open confirmation leads to workspace trust');
  return { dialog, action, descendants };
}

test('the native shell docks Java and database tools around the editor and restores each mode', async () => {
  const { button, events, kinds, viewContainers, root, visible, partSizes } = createWorkbench();
  await flush();
  assert.equal(root.dataset.rocketbrainMode, 'java');
  assert.equal(button('Java Mode').attributes.get('aria-pressed'), 'true');
  assert.ok(events.some(event => event[0] === 'hidden' && event[1] === false && event[2] === 'workbench.parts.activitybar'));
  assert.equal(kinds.get('workbench.view.debug'), 1);
  assert.equal(kinds.get('outline'), 2);
  assert.equal(viewContainers.get('outline'), 'outline');
  assert.equal(events.some(event => event[0] === 'panel-position'), false);
  assert.equal(events.some(event => event[0] === 'open-view' && event[1] === 'outline'), false);

  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(root.dataset.rocketbrainMode, 'database');
  assert.equal(button('Database Mode').attributes.get('aria-pressed'), 'true');
  assert.equal(kinds.get('workbench.view.extension.rocketbrain-database-files'), 2);
  assert.equal(kinds.get('workbench.view.explorer'), 0);
  assert.equal(viewContainers.get('outline'), 'workbench.view.explorer',
    'DataGrip returns native Outline to its Explorer container instead of showing a right-dock tab');
  assert.equal(events.some(event => event[0] === 'panel-position'), false);
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain-database');
  assert.equal(visible.get(2), 'workbench.view.extension.rocketbrain-database-files',
    'DataGrip starts with Database Explorer left and Files right');
  assert.equal(visible.has(1), false);
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 480);

  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(kinds.get('workbench.view.explorer'), 0);
  assert.equal(viewContainers.get('outline'), 'outline', 'Java restores Structure in the right dock');
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.equal(visible.has(2), false);
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 440);
  assert.ok(events.some(event => event[0] === 'open-container' && event[1] === 'workbench.view.extension.rocketbrain'));
});

test('a custom Java view container stays in place when switching to DataGrip and back', async () => {
  const custom = {
    locations: {}, viewLocations: { outline: 0 }, outlineContainer: 'workbench.view.extension.rocketbrain-infrastructure',
    visible: { sidebar: 'workbench.view.extension.rocketbrain' },
    parts: { sidebar: true, auxiliary: false, panel: false }, structureVisible: false,
    panelPosition: 2, sideBarPosition: 0,
  };
  const profileStorage = new Map([
    ['rocketbrain.workbench.layout.java', 'custom'],
    ['rocketbrain.workbench.layoutState.java', JSON.stringify(custom)],
  ]);
  const workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  await flush();
  assert.equal(workbench.viewContainers.get('outline'), 'workbench.view.extension.rocketbrain-infrastructure');
  workbench.button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.viewContainers.get('outline'), 'workbench.view.extension.rocketbrain-infrastructure');
  workbench.button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.viewContainers.get('outline'), 'workbench.view.extension.rocketbrain-infrastructure');
});

test('a custom DataGrip layout can keep Outline in the right dock', async () => {
  const custom = {
    locations: {}, viewLocations: { outline: 2 }, outlineContainer: 'outline',
    visible: { sidebar: 'workbench.view.extension.rocketbrain-database', auxiliary: 'outline' },
    parts: { sidebar: true, auxiliary: true, panel: false }, structureVisible: true,
    panelPosition: 2, sideBarPosition: 0,
  };
  const profileStorage = new Map([
    ['rocketbrain.workbench.layout.database', 'custom'],
    ['rocketbrain.workbench.layoutState.database', JSON.stringify(custom)],
  ]);
  const workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  await flush();
  workbench.button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.kinds.get('outline'), 2);
  assert.equal(workbench.viewContainers.get('outline'), 'outline');
  assert.equal(workbench.visible.get(2), 'outline');
});

test('the header keeps project and branch first while the Java rail separates upper and lower tools', async () => {
  const { header, javaTools, javaBottomTools, button, menus, events } = createWorkbench('intellij');
  await flush();
  assert.deepEqual(header.children.map(group => group.className), [
    'rb-header-project', 'rb-header-branch', 'rb-header-run-configuration', 'rb-database-top-tools',
    'rb-workbench-actions', 'rb-workbench-actions', 'rb-workbench-modes', 'rb-workbench-utilities',
  ]);
  assert.deepEqual(javaTools.children.map(item => item.attributes.get('aria-label')), ['Project', 'Structure', 'Commit']);
  assert.deepEqual(javaBottomTools.children.map(item => item.attributes.get('aria-label')),
    ['Build', 'Run', 'Find', 'Documentation', 'Terminal', 'Problems', 'Version Control', 'Git Log']);
  button('Find').click();
  await flush();
  assert.deepEqual(events.at(-1), ['open-view', 'rocketbrain.java.findResults']);
  assert.equal(button('Build').classList.contains('rb-workbench-compact'), true);
  assert.equal(button('More Tools').parentElement.className, 'rb-workbench-tool-rail');
  const tools = menus.filter(({ id }) => id?.id === 'RocketbrainToolWindowsMenu')
    .map(({ item }) => item.command.title);
  for (const label of ['Commit', 'Git Log', 'Maven', 'Gradle', 'Bookmarks', 'Debug', 'Output', 'Services', 'Java Tools', 'Infrastructure']) {
    assert.ok(tools.includes(label), `${label} stays available through View > Tool Windows`);
  }
});

test('header Project menu routes database project actions and Java Import through native commands', async () => {
  const projectPicks = ['New Project…', 'Open Project…', 'Recent Projects', 'Attach Directory…'];
  const database = createWorkbench('datagrip', false, 1, [], {
    picks: projectPicks,
  });
  await flush();
  const databaseProject = database.header.children[0].children[0];
  for (const expected of ['rocketbrain.db.project.new', 'rocketbrain.db.project.open',
    'rocketbrain.db.project.recent', 'rocketbrain.db.project.attachDirectory']) {
    databaseProject.click();
    await flush();
    await flush();
    assert.ok(database.events.some(event => event[0] === 'command' && event[1] === expected),
      JSON.stringify({ picks: database.events.filter(event => event[0] === 'pick'), remaining: projectPicks }));
  }
  const java = createWorkbench('intellij', false, 1, [], { pick: 'Import Project…' });
  await flush();
  java.header.children[0].children[0].click();
  await flush();
  await flush();
  assert.ok(java.events.some(event => event[0] === 'command' && event[1] === 'rocketbrain.java.importProject'));
  assert.ok(java.menus.some(row => row.id === 'file' && row.item.command?.id === 'rocketbrain.java.importProject'));
  const javaOpen = createWorkbench('intellij', false, 1, [], { pick: 'Open Project…' });
  await flush();
  javaOpen.header.children[0].children[0].click();
  await flush();
  await flush();
  assert.ok(javaOpen.events.some(event => event[0] === 'command' && event[1] === 'rocketbrain.java.openProject'));
});

test('the central titlebar groups use their own flexible grid column without overlapping actions', () => {
  const css = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  assert.match(css, /\.rb-header-run-configuration\s*\{\s*grid-column:\s*3/);
  assert.match(css, /\.rb-database-top-tools\s*\{\s*grid-column:\s*3/);
  assert.match(css, /\.rb-workbench-actions\s*\{\s*grid-column:\s*4/);
  assert.doesNotMatch(css, /:is\(\.rb-workbench-actions,\s*\.rb-database-top-tools\)\s*\{\s*grid-column/);
  assert.doesNotMatch(css, /:is\(\.rb-header-run-configuration,\s*\.rb-database-top-tools\)\s*\{\s*position:\s*absolute/);
});

test('Quick Switch waits for a mode layout and keeps both picker stages open through focus changes', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const options = [];
  const { button, commands, events } = createWorkbench('intellij', false, 1, [], {
    picks: ['Layout', 'Default'],
    beforeOpenViewContainer: id => id === 'workbench.view.extension.rocketbrain-database' ? gate : undefined,
    onPick: (_items, pickOptions) => options.push(pickOptions),
  });
  await flush();
  button('Database Mode').listeners.get('click')();
  await flush();
  const quickSwitch = commands.executeCommand('rocketbrain.desktop.quickSwitchScheme');
  await flush();
  assert.equal(events.some(event => event[0] === 'pick' && event[1] === 'Quick Switch Scheme'), false);
  release();
  await quickSwitch;
  assert.deepEqual(options.map(value => value.placeHolder), ['Quick Switch Scheme', 'Layout']);
  assert.ok(options.every(value => value.ignoreFocusLost === true));
});

test('DataGrip header tool bar opens tools, unpins and pins icons, and toggles independently of side bars', async () => {
  let pinFromMore = false;
  const workbench = createWorkbench('datagrip', false, 1, [], {
    onPick(items, options) {
      if (pinFromMore && options.placeHolder === 'More tool windows') {
        options.onDidTriggerItemButton({ item: items.find(item => item.label === 'Database Output') });
      }
    },
  });
  const { button, commands, events, header, profileStorage, root } = workbench;
  await flush();
  const topBar = header.children.find(group => group.className === 'rb-database-top-tools');
  const pinned = topBar.children[0];
  const topButton = label => pinned.children.find(item => item.attributes.get('aria-label') === label);
  assert.equal(topBar.hidden, false);
  assert.deepEqual(pinned.children.map(item => item.attributes.get('aria-label')),
    ['Database Explorer', 'Database Output', 'Files']);
  topButton('Database Output').listeners.get('click')();
  await flush();
  assert.ok(events.some(event => event[0] === 'open-container' &&
    event[1] === 'workbench.view.extension.rocketbrain-query-panel'));
  assert.equal(workbench.partSizes.get('workbench.parts.panel').height, 468);
  topButton('Database Output').listeners.get('contextmenu')({ clientX: 100, clientY: 30,
    preventDefault() {}, stopPropagation() {} });
  const contextMenu = root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const unpin = contextMenu.children.find(child => child.attributes.get('aria-label') === 'Unpin');
  assert.ok(unpin);
  unpin.listeners.get('click')();
  assert.equal(topButton('Database Output'), undefined);
  assert.ok(JSON.parse(profileStorage.get('rocketbrain.workbench.databasePinnedTools'))
    .every(id => id !== 'workbench.view.extension.rocketbrain-query-panel'));
  pinFromMore = true;
  button('More Database Tool Windows').listeners.get('click')();
  await flush();
  assert.ok(topButton('Database Output'));
	const sideBarEvents = events.filter(event => event[0] === 'hidden' && event[2] === 'workbench.parts.activitybar').length;
  await commands.executeCommand('rocketbrain.desktop.toggleSingleToolWindowBar');
  assert.equal(topBar.hidden, true);
  assert.equal(profileStorage.get('rocketbrain.workbench.singleToolWindowBar'), 'false');
  assert.equal(events.filter(event => event[0] === 'hidden' && event[2] === 'workbench.parts.activitybar').length, sideBarEvents + 1);
  assert.deepEqual(events.at(-1), ['hidden', false, 'workbench.parts.activitybar']);
  await commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  assert.equal(topBar.hidden, true);
  await commands.executeCommand('rocketbrain.desktop.toggleSingleToolWindowBar');
  assert.equal(topBar.hidden, false);
});

test('Database Output Window view mode hosts one result webview and releases it on native close', async () => {
  const messages = [], closed = [], placements = [];
  const webview = {
    container: { style: {} },
    claim(...args) { placements.push(['claim', ...args]); },
    setAnchorElement(...args) { placements.push(['anchor', ...args]); },
    setHtml(value) { placements.push(['html', value]); },
    postMessage(value) { messages.push(value); return Promise.resolve(true); },
    onMessage(handler) { this.receive = handler; return { dispose() { webview.receive = undefined; } }; },
    focus() { placements.push(['focus']); },
    release() { placements.push(['release']); },
    dispose() { placements.push(['dispose']); },
  };
  const mode = { value: 'window' };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    configurationService: {
      keys: () => ({ default: [] }), inspect: () => ({}),
      getValue: key => key === 'rocketbrain.database.resultToolWindowViewMode' ? mode.value : undefined,
      async updateValue(key, value) { if (key === 'rocketbrain.database.resultToolWindowViewMode') mode.value = value; },
    },
    webviewService: { createWebviewOverlay: () => webview },
    externalCommands: {
      'rocketbrain.results.windowMessage': value => messages.push(value),
      'rocketbrain.results.windowClosed': value => closed.push(value),
    },
  });
  await flush();
  const token = 'a'.repeat(64), request = { token, extensionRoot: 'file:///extension', focus: true };
  const response = await workbench.commands.executeCommand('rocketbrain.desktop.resultsWindow.open', request);
  assert.match(response.script, /results\.js$/);
  assert.equal(workbench.auxiliaryWindows.length, 1);
  assert.equal(workbench.auxiliaryWindows[0].options.nativeTitlebar, true);
  assert.equal(placements.find(item => item[0] === 'claim')[2], workbench.auxiliaryWindows[0].window);
  assert.equal(placements.find(item => item[0] === 'anchor')[1].parentElement.className,
    'rb-results-window-shell');
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.resultsWindow.setHtml',
    { token, html: '<p>Result</p>' }), true);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.resultsWindow.postMessage',
    { token, message: { type: 'results' } }), true);
  webview.receive({ message: { type: 'ready' } });
  await flush();
  assert.ok(messages.some(message => message?.message?.type === 'ready'));
  assert.ok(workbench.events.some(event => event[0] === 'close-view' && event[1] === 'rocketbrain.results'));
  assert.deepEqual(await workbench.commands.executeCommand('rocketbrain.desktop.resultsWindow.open', request), response,
    'opening the selected result window does not duplicate its webview');
  assert.equal(workbench.auxiliaryWindows.length, 1);
  workbench.auxiliaryWindows[0].closeByUser();
  await flush();
  assert.deepEqual(closed, [token]);
  assert.equal(placements.some(item => item[0] === 'release'), true);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.resultsWindow.postMessage',
    { token, message: { type: 'results' } }), false);
});

test('Database Output View Mode menu changes the real host and Output focus setting cancels or applies', async () => {
  const key = 'rocketbrain.database.moveFocusToToolWindowInWindowMode';
  const mode = { value: 'dock-pinned' }, writes = [], calls = [];
  let focus = false;
  const configurationService = {
    keys: () => ({ default: [key] }),
    getValue: name => name === 'rocketbrain.database.resultToolWindowViewMode' ? mode.value : undefined,
    inspect: name => name === key ? { defaultValue: false, userValue: focus } : {},
    async updateValue(name, value, target) {
      writes.push([name, value, target]);
      if (name === key) focus = value;
      if (name === 'rocketbrain.database.resultToolWindowViewMode') mode.value = value;
    },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    configurationService,
    externalCommands: {
      'rocketbrain.results.canOpenWindow': () => true,
      'rocketbrain.results.openWindow': () => { calls.push('open'); return true; },
      'rocketbrain.results.closeWindow': () => calls.push('close'),
    },
  });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const openMenu = () => {
    workbench.button('Database Output').listeners.get('contextmenu')({ clientX: 100, clientY: 30,
      preventDefault() {}, stopPropagation() {} });
  };
  openMenu();
  const window = descendants(menu()).find(element => element.textContent === 'Window' &&
    element.attributes.get('role') === 'menuitemradio');
  assert.ok(window, 'Window appears below the actual Database Output View Mode menu');
  window.click(); await flush();
  assert.equal(mode.value, 'window');
  assert.deepEqual(calls, ['open']);
  openMenu();
  const dock = descendants(menu()).find(element => element.textContent === 'Dock Pinned' &&
    element.attributes.get('role') === 'menuitemradio');
  dock.click(); await flush();
  assert.equal(mode.value, 'dock-pinned');
  assert.deepEqual(calls, ['open', 'close']);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = () => descendants(dialog()).find(element => element.attributes.get('aria-label') ===
    'Move focus to the tool window in window mode');
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  assert.equal(field().checked, false);
  field().checked = true; field().listeners.get('change')();
  button('Cancel').click();
  assert.equal(writes.some(write => write[0] === key), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  field().checked = true; field().listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes.findLast(write => write[0] === key), [key, true, 2]);
});

test('DataGrip header tool window bar right-click toggles names and persists the choice', async () => {
  const first = createWorkbench('datagrip');
  await flush();
  const bar = first.header.children.find(group => group.className === 'rb-database-top-tools');
  let prevented = false;
  bar.listeners.get('contextmenu')({ clientX: 300, clientY: 40,
    preventDefault() { prevented = true; }, stopPropagation() {} });
  assert.equal(prevented, true);
  const menu = () => first.root.children.find(child => child.className.includes('rb-database-bar-context-menu'));
  assert.ok(menu());
  assert.equal(menu().children[0].textContent, 'Show Tool Window Names');
  assert.equal(menu().children[0].attributes.get('aria-checked'), 'false');
  menu().children[0].listeners.get('click')();
  assert.equal(menu(), undefined);
  assert.equal(bar.classList.contains('rb-show-tool-window-names'), true);
  assert.equal(first.profileStorage.get('rocketbrain.workbench.databaseToolWindowNames'), 'true');

  const restored = createWorkbench('datagrip', false, 1, [], { profileStorage: first.profileStorage });
  await flush();
  const restoredBar = restored.header.children.find(group => group.className.includes('rb-database-top-tools'));
  assert.equal(restoredBar.classList.contains('rb-show-tool-window-names'), true);
  restoredBar.listeners.get('contextmenu')({ clientX: 300, clientY: 40,
    preventDefault() {}, stopPropagation() {} });
  const restoredMenu = restored.root.children.find(child => child.className.includes('rb-database-bar-context-menu'));
  assert.equal(restoredMenu.children[0].attributes.get('aria-checked'), 'true');
  let escaped = false;
  restored.documentListeners.get('keydown')({ key: 'Escape',
    preventDefault() { escaped = true; }, stopPropagation() {} });
  assert.equal(escaped, true);
  assert.equal(restored.root.children.some(child => child.className.includes('rb-database-bar-context-menu')), false);
  const css = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  assert.match(css, /\.rb-database-top-tools\.rb-show-tool-window-names/);
});

test('side tool window bars open the names menu in place and share the header preference', async () => {
  const first = createWorkbench('intellij');
  await flush();
  let prevented = false;
  first.rail.listeners.get('contextmenu')({ clientX: 19, clientY: 100,
    preventDefault() { prevented = true; }, stopPropagation() {} });
  assert.equal(prevented, true);
  const menu = () => first.root.children.find(child => child.className.includes('rb-side-bar-context-menu'));
  assert.equal(menu().children[0].textContent, 'Show Tool Window Names');
  assert.equal(menu().children[0].attributes.get('aria-checked'), 'false');
  menu().children[0].click();
  assert.equal(menu(), undefined);
  assert.equal(first.rail.classList.contains('rb-show-tool-window-names'), true);
  assert.equal(first.javaRightTools.classList.contains('rb-show-tool-window-names'), true);
  assert.equal(first.profileStorage.get('rocketbrain.workbench.toolWindowNames'), 'true');
  first.javaRightTools.listeners.get('contextmenu')({ clientX: 1410, clientY: 100,
    preventDefault() {}, stopPropagation() {} });
  assert.equal(menu().children[0].attributes.get('aria-checked'), 'true');
  first.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(menu(), undefined);
  assert.equal(first.activeElement, first.javaRightTools, 'Escape returns focus to the clicked side bar');

  const restored = createWorkbench('datagrip', false, 1, [], { profileStorage: first.profileStorage });
  await flush();
  const header = restored.header.children.find(group => group.className.includes('rb-database-top-tools'));
  assert.equal(header.classList.contains('rb-show-tool-window-names'), true);
  assert.equal(restored.rail.classList.contains('rb-show-tool-window-names'), true);
  await restored.commands.executeCommand('rocketbrain.desktop.toggleSingleToolWindowBar');
  assert.equal(restored.activityBarVisible, true);
  restored.rail.listeners.get('contextmenu')({ clientX: 19, clientY: 100,
    preventDefault() {}, stopPropagation() {} });
  const sideMenu = restored.root.children.find(child => child.className.includes('rb-side-bar-context-menu'));
  assert.equal(sideMenu.children[0].attributes.get('aria-checked'), 'true');
  sideMenu.children[0].click();
  assert.equal(restored.rail.classList.contains('rb-show-tool-window-names'), false);
  assert.equal(header.classList.contains('rb-show-tool-window-names'), false);
  const css = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  assert.match(css, /\.rb-workbench-tool-rail\.rb-show-tool-window-names \.rb-workbench-button > \.rb-workbench-label/);
});

test('double Alt hold temporarily reveals hidden side bars without persisting or changing focus', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  assert.equal(workbench.activityBarVisible, false);
  const saved = workbench.profileStorage.get('rocketbrain.workbench.toolWindowBarsHidden.java');
  const position = workbench.sidebarPosition;
  const visibleTools = [...workbench.visible];
  const editor = workbench.part('workbench.parts.editor');
  editor.focus();
  const keydown = (key, options = {}) => workbench.windowListeners.get('keydown')({ key,
    repeat: false, ctrlKey: false, shiftKey: false, metaKey: false,
    preventDefault() {}, ...options });
  const keyup = key => workbench.windowListeners.get('keyup')({ key });
  keydown('Alt'); keyup('Alt');
  assert.equal(workbench.activityBarVisible, false, 'one Alt press leaves the saved state intact');
  keydown('Alt');
  assert.equal(workbench.activityBarVisible, true);
  assert.equal(workbench.javaRightTools.hidden, false);
  assert.equal(workbench.activeElement, editor);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.toolWindowBarsHidden.java'), saved);
  assert.equal(workbench.sidebarPosition, position);
  assert.deepEqual([...workbench.visible], visibleTools, 'the gesture does not open a tool window');
  workbench.rail.focus();
  keyup('Alt');
  assert.equal(workbench.activityBarVisible, false);
  assert.equal(workbench.javaRightTools.hidden, true);
  assert.equal(workbench.activeElement, editor, 'release restores focus if the temporary bar held it');
  keydown('Alt'); keyup('Alt'); keydown('4', { altKey: true });
  assert.equal(workbench.activityBarVisible, false, 'an Alt shortcut does not trigger the gesture');
  keydown('Alt'); keyup('Alt'); keydown('Alt');
  await workbench.commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  keyup('Alt');
  assert.equal(workbench.activityBarVisible, true, 'an explicit toggle replaces the temporary state');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.toolWindowBarsHidden.java'), 'false');

  const database = createWorkbench('datagrip');
  await flush();
  const dbDown = key => database.windowListeners.get('keydown')({ key, repeat: false,
    ctrlKey: false, shiftKey: false, metaKey: false, preventDefault() {} });
  const dbUp = key => database.windowListeners.get('keyup')({ key });
  dbDown('Alt'); dbUp('Alt'); dbDown('Alt');
  assert.equal(database.activityBarVisible, true);
  assert.equal(database.javaRightTools.hidden, true, 'the Java right bar stays out of Database mode');
  database.windowListeners.get('blur')();
  assert.equal(database.activityBarVisible, false);
  assert.equal(database.profileStorage.get('rocketbrain.workbench.toolWindowBarsHidden.database'), undefined);
  dbDown('Alt'); dbUp('Alt'); dbDown('Alt');
  database.button('Java Mode').click(); await flush();
  assert.equal(database.activityBarVisible, true, 'switching modes applies the Java bar preference');
  assert.equal(database.javaRightTools.hidden, false);
});

test('DataGrip top tool buttons retain their dragged order across a profile restart', async () => {
  const first = createWorkbench('datagrip');
  await flush();
  const topBar = first.header.children.find(group => group.className === 'rb-database-top-tools');
  const pinned = topBar.children[0];
  const topButton = label => pinned.children.find(item => item.attributes.get('aria-label') === label);
  const dataTransfer = { setData() {}, dropEffect: '' };
  topButton('Database Output').listeners.get('dragstart')({ dataTransfer });
  let accepted = false;
  topButton('Database Explorer').listeners.get('dragover')({ dataTransfer,
    preventDefault() { accepted = true; }, stopPropagation() {} });
  assert.equal(accepted, true);
  topButton('Database Explorer').listeners.get('drop')({ dataTransfer, preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(pinned.children.map(item => item.attributes.get('aria-label')),
    ['Database Output', 'Database Explorer', 'Files']);
  assert.deepEqual(JSON.parse(first.profileStorage.get('rocketbrain.workbench.databasePinnedTools')).slice(0, 2),
    ['workbench.view.extension.rocketbrain-query-panel', 'workbench.view.extension.rocketbrain-database']);
  assert.equal(first.root.children.some(child => child.className === 'rb-tool-drop-overlay'), false);

  const restored = createWorkbench('datagrip', false, 1, [], { profileStorage: first.profileStorage });
  await flush();
  const restoredPinned = restored.header.children.find(group => group.className === 'rb-database-top-tools').children[0];
  assert.deepEqual(restoredPinned.children.map(item => item.attributes.get('aria-label')),
    ['Database Output', 'Database Explorer', 'Files']);
});

test('DataGrip drops a saved Agent Sessions pin while preserving database tool pins', async () => {
  const profileStorage = new Map([['rocketbrain.workbench.databasePinnedTools', JSON.stringify([
    'rocketbrain.agentSessions.view', 'workbench.view.extension.rocketbrain-database',
    'workbench.view.extension.rocketbrain-query-panel'
  ])]]);
  const restored = createWorkbench('datagrip', false, 1, [], { profileStorage });
  await flush();
  const pinned = restored.header.children.find(group => group.className === 'rb-database-top-tools').children[0];
  assert.deepEqual(pinned.children.map(item => item.attributes.get('aria-label')),
    ['Database Explorer', 'Database Output']);
});

test('turning off the default DataGrip top bar reveals side tools until the user explicitly hides them', async () => {
  const first = createWorkbench('datagrip');
  await flush();
  assert.equal(first.activityBarVisible, false);
  await first.commands.executeCommand('rocketbrain.desktop.toggleSingleToolWindowBar');
  assert.equal(first.activityBarVisible, true);
  assert.equal(first.profileStorage.get('rocketbrain.workbench.toolWindowBarsExplicit.database'), undefined);
  const restoredDefault = createWorkbench('datagrip', false, 1,
    [[0, 'workbench.view.extension.rocketbrain-database']], { profileStorage: first.profileStorage });
  await flush();
  assert.equal(restoredDefault.activityBarVisible, true, 'restart preserves the default side rail fallback');
  await first.commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  assert.equal(first.activityBarVisible, false);
  assert.equal(first.profileStorage.get('rocketbrain.workbench.toolWindowBarsExplicit.database'), 'true');
  await first.commands.executeCommand('rocketbrain.desktop.toggleSingleToolWindowBar');
  assert.equal(first.activityBarVisible, false);
  await first.commands.executeCommand('rocketbrain.desktop.toggleSingleToolWindowBar');
  assert.equal(first.activityBarVisible, false, 'explicit side rail hiding survives another top bar toggle');
  const restoredExplicit = createWorkbench('datagrip', false, 1,
    [[0, 'workbench.view.extension.rocketbrain-database']], { profileStorage: first.profileStorage });
  await flush();
  assert.equal(restoredExplicit.activityBarVisible, false);
});

test('IDEA and DataGrip remember their own side tool bar state across mode switches', async () => {
  const workbench = createWorkbench('datagrip');
  const { button, commands, profileStorage } = workbench;
  await flush();
  assert.equal(workbench.activityBarVisible, false, 'DataGrip starts with its header bar and no side bar');
  assert.equal(profileStorage.get('rocketbrain.workbench.singleToolWindowBar'), undefined);
  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.activityBarVisible, true, 'IDEA shows its side tool bar by default');
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.activityBarVisible, false);
  await commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  assert.equal(workbench.activityBarVisible, true);
  assert.equal(profileStorage.get('rocketbrain.workbench.toolWindowBarsHidden.database'), 'false');
  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.activityBarVisible, true);
  await commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  assert.equal(workbench.activityBarVisible, false);
  assert.equal(profileStorage.get('rocketbrain.workbench.toolWindowBarsHidden.java'), 'true');
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.activityBarVisible, true);
  const restored = createWorkbench('datagrip', false, 1,
    [[0, 'workbench.view.extension.rocketbrain-database']], { profileStorage });
  await flush();
  assert.equal(restored.activityBarVisible, true);
});

test('IDEA right Database Explorer opens its tree, closes, and restores independently of DataGrip', async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8'));
  const explorerView = manifest.contributes.views['rocketbrain-database']
    .find(view => view.id === 'rocketbrain.databases');
  assert.equal(explorerView.when, undefined, 'the shared tree must be available in IDEA mode');

  const opened = [];
  const workbench = createWorkbench('intellij', false, 1, [], {
    beforeOpenViewContainer(id, focus) { if (id === 'workbench.view.extension.rocketbrain-database') opened.push(focus); },
  });
  await flush();
  const explorer = workbench.javaRightTools.children.find(child =>
    child.attributes.get('aria-label') === 'Database Explorer');
  assert.deepEqual(workbench.javaRightTools.children.map(child => child.attributes.get('aria-label')),
    ['Database Explorer', 'Maven', 'Gradle']);
  assert.equal(workbench.kinds.get('workbench.view.extension.rocketbrain-database'), 2);
  assert.equal(workbench.visible.has(2), false);
  explorer.click(); await flush();
  assert.equal(opened.at(-1), true, 'the button focuses the actual view container');
  assert.equal(workbench.visible.get(2), 'workbench.view.extension.rocketbrain-database');
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.equal(explorer.attributes.get('aria-pressed'), 'true');
  explorer.click(); await flush();
  assert.equal(workbench.visible.has(2), false);
  assert.equal(explorer.attributes.get('aria-pressed'), 'false');
  explorer.click(); await flush();

  workbench.button('Database Mode').click(); await flush();
  assert.equal(workbench.kinds.get('workbench.view.extension.rocketbrain-database'), 0);
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain-database');
  assert.equal(workbench.visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.equal(workbench.javaRightTools.hidden, true);
  workbench.button('Java Mode').click(); await flush();
  assert.equal(workbench.kinds.get('workbench.view.extension.rocketbrain-database'), 2);
  assert.equal(workbench.visible.get(2), 'workbench.view.extension.rocketbrain-database');
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.equal(explorer.attributes.get('aria-pressed'), 'true');

  const restarted = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']], { profileStorage: workbench.profileStorage });
  await flush();
  assert.equal(restarted.kinds.get('workbench.view.extension.rocketbrain-database'), 2);
  assert.equal(restarted.visible.get(2), 'workbench.view.extension.rocketbrain-database');
  assert.equal(restarted.visible.get(0), 'workbench.view.extension.rocketbrain');
});

test('IDEA right Database Explorer opens View Options in its toolbar menu', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], {
    auxiliaryPaneTitles: ['Database Explorer'], databaseViewOptionsAction: true,
    externalCommands: { 'rocketbrain.schemaCatalog.viewOptions': request => {
      assert.equal(request.operation, 'snapshot');
      return { active: true, offer: { generation: 1 }, kinds: [{ kind: 'table', label: 'Tables' }],
        options: { hiddenKinds: [], groupSchemaObjects: true, allNamespaces: false,
          showEmptyGroups: true, commentsInsteadOfDetails: false, schemaRefreshTime: false } };
    } },
  });
  await flush();
  workbench.javaRightTools.children.find(child =>
    child.attributes.get('aria-label') === 'Database Explorer').click();
  await flush();
  const pane = workbench.part('workbench.parts.auxiliarybar')
    .querySelectorAll('.monaco-pane-view .pane-header')[0];
  assert.equal(pane.classList.contains('rb-database-explorer-header'), true);
  const action = pane.children.find(child => child.className === 'actions').children[0];
  let intercepted = false;
  pane.listeners.get('click')({ target: action, preventDefault() { intercepted = true; },
    stopImmediatePropagation() {} });
  await flush(); await flush();
  assert.equal(intercepted, true);
  const menu = workbench.root.children.find(child =>
    child.className.includes('rb-database-view-options-menu'));
  assert.ok(menu, 'the Java right toolbar opens the same anchored View Options menu');
  assert.deepEqual(menu.children.map(row => row.children[0].textContent),
    ['Filter', 'View in Groups', 'Show Elements', 'Node Details']);
});

test('a pre-right-rail default Java profile migrates Database Explorer without changing a custom layout', async () => {
  const oldDefault = new Map([
    ['rocketbrain.workbench.layout.java', 'default'],
    ['rocketbrain.workbench.layoutState.java', ''],
  ]);
  const previousDefault = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']],
    { profileStorage: oldDefault, initialFilesLocation: 2, initialDebugLocation: 1 });
  await flush();
  assert.equal(previousDefault.kinds.get('workbench.view.extension.rocketbrain-database'), 2);
  assert.equal(oldDefault.get('rocketbrain.workbench.layout.java'), 'default');
  previousDefault.javaRightTools.children.find(child =>
    child.attributes.get('aria-label') === 'Database Explorer').click();
  await flush();
  assert.equal(previousDefault.visible.get(2), 'workbench.view.extension.rocketbrain-database');
  assert.equal(previousDefault.visible.get(0), 'workbench.view.extension.rocketbrain');

  const customStorage = new Map([['rocketbrain.workbench.layout.java', 'custom']]);
  const previousCustom = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']],
    { profileStorage: customStorage, initialFilesLocation: 2, initialDebugLocation: 1 });
  await flush();
  assert.equal(previousCustom.kinds.get('workbench.view.extension.rocketbrain-database'), 0);
  assert.equal(customStorage.get('rocketbrain.workbench.layout.java'), 'custom');
});

test('a reopened Java default hides a Code OSS-restored Database pane while preserving user-opened panes', async () => {
  const profileStorage = new Map([['rocketbrain.workbench.layout.java', 'default']]);
  const restored = [
    [0, 'workbench.view.extension.rocketbrain'],
    [2, 'workbench.view.extension.rocketbrain-database'],
  ];
  const defaultJava = createWorkbench('intellij', false, 1, restored, { profileStorage });
  await flush();
  assert.equal(defaultJava.visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.equal(defaultJava.visible.has(2), false, 'the default IDEA right rail starts collapsed');
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.java'), 'default');
  defaultJava.button('Database Mode').click(); await flush();
  assert.equal(defaultJava.visible.get(0), 'workbench.view.extension.rocketbrain-database');
  assert.equal(defaultJava.visible.get(2), 'workbench.view.extension.rocketbrain-database-files');

  const chosenJava = createWorkbench('intellij');
  await flush();
  chosenJava.button('Database Explorer').click(); await flush();
  assert.equal(chosenJava.profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
  const reopened = createWorkbench('intellij', false, 1, restored,
    { profileStorage: chosenJava.profileStorage });
  await flush();
  assert.equal(reopened.visible.get(2), 'workbench.view.extension.rocketbrain-database');
  assert.equal(reopened.profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
});

test('fresh DataGrip opens Files on the right and keeps a user-hidden Files layout across modes and restart', async () => {
  const workbench = createWorkbench('datagrip', false, 1, [], { workbenchWidth: 1366 });
  const { button, partSizes, profileStorage, visible } = workbench;
  await flush();
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 455);
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain-database');
  assert.equal(visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.equal(workbench.viewExpanded.get('rocketbrain.dbFiles'), true);
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'default');
  button('Files').listeners.get('click')();
  await flush();
  assert.equal(visible.has(2), false);
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'custom');
  partSizes.set('workbench.parts.sidebar', { width: 520, height: 800 });
  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(visible.has(2), false, 'Java does not inherit the DataGrip Files tool window');
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(visible.has(2), false);
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 520);

  const restored = createWorkbench('datagrip', false, 1,
    [[0, 'workbench.view.extension.rocketbrain-database']], { profileStorage, workbenchWidth: 1366 });
  await flush();
  assert.equal(restored.visible.has(2), false);
  assert.equal(restored.partSizes.get('workbench.parts.sidebar').width, 520);
  await restored.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(restored.visible.get(0), 'workbench.view.extension.rocketbrain-database');
  assert.equal(restored.visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.equal(restored.partSizes.get('workbench.parts.sidebar').width, 455);
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'default');

  const defaultAfterRestart = createWorkbench('datagrip', false, 1,
    [[0, 'workbench.view.extension.rocketbrain-database'],
      [2, 'workbench.view.extension.rocketbrain-database-files']],
    { profileStorage, workbenchWidth: 1366, initialSideBarWidth: 455,
      initialFilesLocation: 2, initialDebugLocation: 1 });
  await flush();
  assert.equal(defaultAfterRestart.visible.get(0), 'workbench.view.extension.rocketbrain-database');
  assert.equal(defaultAfterRestart.visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'default');
});

test('an older DataGrip default profile gains Files on the right', async () => {
  const profileStorage = new Map([
    ['rocketbrain.workbench.layout.database', 'default'],
    ['rocketbrain.workbench.defaultSideBarWidth.database', '480'],
  ]);
  const restored = createWorkbench('datagrip', false, 1,
    [[0, 'workbench.view.extension.rocketbrain-database']],
    { profileStorage, initialSideBarWidth: 480, initialFilesLocation: 2, initialDebugLocation: 1 });
  await flush();
  assert.equal(restored.visible.get(0), 'workbench.view.extension.rocketbrain-database');
  assert.equal(restored.visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'default');
});

test('DataGrip Files and Alt+4 open its own tree in the right dock and restore native Explorer in Java', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.focusFilesTool');
  assert.equal(workbench.kinds.get('workbench.view.extension.rocketbrain-database-files'), 2);
  assert.equal(workbench.kinds.get('workbench.view.explorer'), 0);
  assert.equal(workbench.visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.ok(workbench.events.some(event => event[0] === 'open-view' && event[1] === 'rocketbrain.dbFiles'));
  assert.equal(workbench.viewExpanded.get('rocketbrain.dbFiles'), true);
  assert.equal(workbench.viewExpanded.get('workbench.explorer.fileView'), true);
  workbench.button('Java Mode').click();
  await flush();
  assert.equal(workbench.kinds.get('workbench.view.explorer'), 0);
  assert.equal(workbench.viewExpanded.get('workbench.explorer.fileView'), true);
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
});

test('Database Output starts hidden and stays hidden through mode switches and a restored profile', async () => {
  const { button, visible, profileStorage } = createWorkbench('datagrip');
  const click = async label => {
    button(label).listeners.get('click')();
    await flush();
  };
  await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'default');
  assert.equal(visible.has(1), false);

  await click('Database Output');
  assert.equal(visible.get(1), 'workbench.view.extension.rocketbrain-query-panel');
  await click('Database Output');
  assert.equal(visible.has(1), false);
  await click('Java Mode');
  assert.equal(visible.has(1), false);
  await click('Database Mode');
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain-database');
  assert.equal(visible.has(1), false);

  const restored = createWorkbench('datagrip', false, 1,
    [[0, 'workbench.view.extension.rocketbrain-database']], { profileStorage });
  await flush();
  assert.equal(restored.visible.has(1), false);
  assert.equal(restored.visible.get(0), 'workbench.view.extension.rocketbrain-database');
});

test('a fresh Database Output gets a readable height once and keeps stored panel sizes', async () => {
  const shownPanelHeights = [];
  let fresh;
  fresh = createWorkbench('datagrip', false, 1, [], { beforeOpenViewContainer(id) {
    if (id === 'workbench.view.extension.rocketbrain-query-panel' && shownPanelHeights.length === 0) {
      fresh.partSizes.set('workbench.parts.panel', { width: 900, height: 300 });
      shownPanelHeights.push(300);
    }
  } });
  await flush();
  assert.equal(fresh.partSizes.get('workbench.parts.panel').height, 240);
  fresh.button('Files').click();
  await flush();
  assert.equal(fresh.profileStorage.get('rocketbrain.workbench.layout.database'), 'custom');
  fresh.button('Database Output').click();
  await flush();
  assert.deepEqual(shownPanelHeights, [300]);
  assert.equal(fresh.partSizes.get('workbench.parts.panel').height, 468);
  fresh.button('Database Output').click();
  await flush();
  fresh.partSizes.set('workbench.parts.panel', { width: 900, height: 360 });
  fresh.button('Database Output').click();
  await flush();
  assert.equal(fresh.partSizes.get('workbench.parts.panel').height, 360);

  const adjustedBeforeResult = createWorkbench('datagrip');
  await flush();
  adjustedBeforeResult.partSizes.set('workbench.parts.panel', { width: 900, height: 520 });
  adjustedBeforeResult.button('Database Output').click();
  await flush();
  assert.equal(adjustedBeforeResult.partSizes.get('workbench.parts.panel').height, 520);

  const saved = createWorkbench('datagrip', false, 1, [], { profileStorage: new Map([
    ['rocketbrain.workbench.firstRunComplete.v1', 'true'],
    ['rocketbrain.workbench.layout.database', 'default']
  ]) });
  await flush();
  saved.partSizes.set('workbench.parts.panel', { width: 900, height: 315 });
  saved.button('Database Output').click();
  await flush();
  assert.equal(saved.partSizes.get('workbench.parts.panel').height, 315);
});

test('a tool window moved through View keeps its chosen location when modes change', async () => {
  const { button, kinds, profileStorage } = createWorkbench('datagrip');
  await flush();
  kinds.set('workbench.view.extension.rocketbrain-database-files', 0);
  button('Java Mode').listeners.get('click')();
  await flush();
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'custom');
  assert.equal(kinds.get('workbench.view.extension.rocketbrain-database-files'), 0);
});

test('a tool button context menu moves only its own container or view and Escape closes it', async () => {
  const workbench = createWorkbench('intellij');
  const { button, documentListeners, events, kinds, moveCalls, profileStorage, root } = workbench;
  await flush();
  const popup = () => root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const open = label => button(label).listeners.get('contextmenu')({
    clientX: 24, clientY: 80, preventDefault() {}, stopPropagation() {},
  });
  const choose = destination => {
    const row = popup().children.find(child => child.children[0]?.textContent === 'Move to');
    row.children[0].listeners.get('mouseenter')();
    row.children[1].children.find(item => item.attributes.get('aria-label') === destination)
      .listeners.get('click')();
  };

  open('Project');
  assert.equal(popup().attributes.get('aria-label'), 'Project tool window');
  assert.deepEqual(popup().children.find(child => child.children[0]?.textContent === 'Move to')
    .children[1].children.map(item => item.textContent),
    ['Left', 'Right', 'Top', 'Bottom']);
  choose('Right');
  await flush();
  assert.equal(popup(), undefined);
  assert.deepEqual(moveCalls.at(-1), ['container', 'workbench.view.extension.rocketbrain', 2]);
  assert.equal(kinds.get('rocketbrain.bookmarks.view'), 0);
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
  assert.ok(events.some(event => event[0] === 'open-container' && event[1] === 'workbench.view.extension.rocketbrain'));

  open('Structure');
  choose('Top');
  await flush();
  assert.deepEqual(moveCalls.at(-1), ['view', 'outline', 1]);
  assert.ok(events.some(event => event[0] === 'panel-position' && event[1] === 3));
  assert.equal(kinds.get('workbench.view.debug'), 1);

  button('Structure').listeners.get('keydown')({ key: 'F10', shiftKey: true,
    preventDefault() {}, stopPropagation() {} });
  assert.ok(popup());
  documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(popup(), undefined);
  assert.equal(documentListeners.has('keydown'), false);
});

test('the active tool header exposes its own Options menu and saves a move immediately', async () => {
  const workbench = createWorkbench('intellij');
  const { button, kinds, moveCalls, profileStorage, root, toolHeader } = workbench;
  await flush();
  const title = toolHeader('sidebar');
  const options = title.children.find(child => child.className.includes('rb-tool-header-options'));
  assert.equal(options.hidden, false);
  assert.equal(options.attributes.get('aria-label'), 'Options for Project');

  options.listeners.get('click')({ stopPropagation() {} });
  let popup = root.children.find(child => child.className === 'rb-tool-window-context-menu');
  assert.equal(popup.attributes.get('aria-label'), 'Project tool window');
  const move = popup.children.find(child => child.children[0]?.textContent === 'Move to');
  move.children[0].listeners.get('mouseenter')();
  move.children[1].children.find(item => item.textContent === 'Right').listeners.get('click')();
  await flush();
  assert.deepEqual(moveCalls.at(-1), ['container', 'workbench.view.extension.rocketbrain', 2]);
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.layoutState.java'))
    .locations['workbench.view.extension.rocketbrain'], 2);

  const label = title.children[0];
  let intercepted = false;
  title.listeners.get('contextmenu')({ target: label, clientX: 35, clientY: 62,
    preventDefault() { intercepted = true; }, stopImmediatePropagation() {} });
  assert.equal(intercepted, false, 'a hidden header must not claim the native context menu');
  assert.equal(options.hidden, true);
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(options.attributes.get('aria-label'), 'Options for Database Explorer');
  assert.equal(options.hidden, false);
  title.listeners.get('contextmenu')({ target: label, clientX: 35, clientY: 62,
    preventDefault() { intercepted = true; }, stopImmediatePropagation() {} });
  assert.equal(intercepted, true);
  popup = root.children.find(child => child.className === 'rb-tool-window-context-menu');
  assert.equal(popup.attributes.get('aria-label'), 'Database Explorer tool window');
  assert.equal(kinds.get('workbench.view.extension.rocketbrain-database'), 0);
});

test('DataGrip Explorer keeps one visible title while retaining its view action row', async () => {
  const workbench = createWorkbench('datagrip', false, 1, [], {
    sidebarPaneTitles: ['Database Explorer', 'Schema Catalog'],
  });
  await flush();
  const host = workbench.part('workbench.parts.sidebar');
  const [explorerHeader, catalogHeader] = host.querySelectorAll('.monaco-pane-view .pane-header');
  assert.equal(host.classList.contains('rb-single-database-explorer'), true);
  assert.equal(explorerHeader.classList.contains('rb-database-explorer-header'), true);
  assert.equal(catalogHeader.classList.contains('rb-database-explorer-header'), false);
  assert.equal(workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options')).attributes.get('aria-label'),
  'Options for Database Explorer');
  workbench.button('Java Mode').click();
  await flush();
  assert.equal(host.classList.contains('rb-single-database-explorer'), false);
  assert.equal(explorerHeader.classList.contains('rb-database-explorer-header'), false);
  workbench.button('Database Mode').click();
  await flush();
  assert.equal(explorerHeader.classList.contains('rb-database-explorer-header'), true);
});

test('Database Explorer toolbar View Options opens anchored functional submenus', async () => {
  const options = { hiddenKinds: [], groupSchemaObjects: true, allNamespaces: false,
    showEmptyGroups: true, commentsInsteadOfDetails: false, schemaRefreshTime: false };
  const calls = [];
  let generation = 1;
  const workbench = createWorkbench('datagrip', false, 1, [], {
    sidebarPaneTitles: ['Database Explorer'], databaseViewOptionsAction: true,
    externalCommands: { 'rocketbrain.schemaCatalog.viewOptions': request => {
      calls.push(request);
      if (request.operation === 'snapshot') return { active: true, offer: { generation },
        kinds: [{ kind: 'table', label: 'Tables' }, { kind: 'view', label: 'Views' }],
        options: structuredClone(options) };
      assert.equal(request.offer.generation, generation);
      if (request.id === 'filterKinds') options.hiddenKinds = [...request.hiddenKinds];
      else options[request.id] = request.value;
      generation++;
      return request.value;
    } },
  });
  await flush();
  const pane = workbench.part('workbench.parts.sidebar').querySelectorAll('.monaco-pane-view .pane-header')[0];
  const action = pane.children.find(child => child.className === 'actions').children[0];
  let intercepted = false;
  pane.listeners.get('click')({ target: action, preventDefault() { intercepted = true; },
    stopImmediatePropagation() {} });
  await flush(); await flush();
  assert.equal(intercepted, true);
  let menu = workbench.root.children.find(child =>
    child.className.includes('rb-database-view-options-menu'));
  assert.ok(menu);
  assert.equal(menu.attributes.get('aria-label'), 'Database Explorer View Options');
  assert.deepEqual(menu.children.map(row => row.children[0].textContent),
    ['Filter', 'View in Groups', 'Show Elements', 'Node Details']);
  const filter = menu.children[0];
  filter.children[0].listeners.get('click')();
  const table = filter.children[1].children[0].children[0];
  assert.equal(table.attributes.get('aria-checked'), 'true');
  table.listeners.get('click')(); await flush(); await flush();
  assert.deepEqual(options.hiddenKinds, [], 'Filter stages choices until the Explorer is clicked');
  assert.equal(menu.parentElement, workbench.root, 'the menu remains at the toolbar while filtering');
  assert.equal(menu.children[0].children[1].children[0].children[0].attributes.get('aria-checked'), 'false');
  workbench.documentListeners.get('pointerdown')({ target: pane });
  await flush(); await flush();
  assert.deepEqual(options.hiddenKinds, ['table']);
  assert.equal(menu.parentElement, undefined);
  pane.listeners.get('click')({ target: action, preventDefault() {}, stopImmediatePropagation() {} });
  await flush(); await flush();
  menu = workbench.root.children.find(child => child.className.includes('rb-database-view-options-menu'));
  assert.equal(menu.children[0].children[1].children[0].children[0].attributes.get('aria-checked'), 'false');
  menu.children[1].children[0].listeners.get('click')();
  menu.children[1].children[1].children[0].children[0].listeners.get('click')();
  await flush(); await flush();
  assert.equal(options.groupSchemaObjects, false);
  assert.equal(calls.filter(call => call.operation === 'set').length, 2);
  menu.children[0].children[0].listeners.get('click')();
  menu.children[0].children[1].children[1].children[0].listeners.get('click')();
  workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(options.hiddenKinds, ['table'], 'Escape discards an unapplied Filter change');
});

test('saved read-only provider View Options shows only its observed Filter category', async () => {
  const workbench = createWorkbench('datagrip', false, 1, [], {
    sidebarPaneTitles: ['Database Explorer'], databaseViewOptionsAction: true,
    externalCommands: { 'rocketbrain.schemaCatalog.viewOptions': request => {
      assert.equal(request.operation, 'snapshot');
      return { active: true, offer: { engine: 'sqlite' },
        kinds: [{ kind: 'table', label: 'Tables' }, { kind: 'view', label: 'Views' }],
        capabilities: ['filterKinds'],
        options: { hiddenKinds: [], groupSchemaObjects: false, allNamespaces: false,
          showEmptyGroups: false, commentsInsteadOfDetails: false, schemaRefreshTime: false } };
    } }
  });
  await flush();
  const pane = workbench.part('workbench.parts.sidebar')
    .querySelectorAll('.monaco-pane-view .pane-header')[0];
  const action = pane.children.find(child => child.className === 'actions').children[0];
  pane.listeners.get('click')({ target: action, preventDefault() {}, stopImmediatePropagation() {} });
  await flush(); await flush();
  const menu = workbench.root.children.find(child =>
    child.className.includes('rb-database-view-options-menu'));
  assert.ok(menu);
  assert.deepEqual(menu.children.map(row => row.children[0].textContent), ['Filter']);
  assert.deepEqual(menu.children[0].children[1].children.map(row => row.children[0].textContent),
    ['Tables', 'Views']);
});

test('DataGrip Explorer Options toggles its view toolbar without hiding the tool window', async () => {
  const first = createWorkbench('datagrip', false, 1, [], {
    sidebarPaneTitles: ['Database Explorer'],
  });
  await flush();
  const host = first.part('workbench.parts.sidebar');
  const pane = host.querySelectorAll('.monaco-pane-view .pane-header')[0];
  const options = first.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.listeners.get('click')({ stopPropagation() {} });
  const menu = () => first.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const show = menu().children.find(child => child.textContent === 'Show Toolbar');
  assert.equal(show.attributes.get('aria-checked'), 'true');
  show.listeners.get('click')();
  assert.equal(pane.classList.contains('rb-database-explorer-toolbar-hidden'), true);
  assert.equal(first.profileStorage.get('rocketbrain.workbench.databaseExplorerToolbarVisible'), 'false');
  assert.equal(options.hidden, false, 'the Options entry remains available to restore the toolbar');

  const restored = createWorkbench('datagrip', false, 1, [], {
    profileStorage: first.profileStorage, sidebarPaneTitles: ['Database Explorer'],
  });
  await flush();
  const restoredPane = restored.part('workbench.parts.sidebar')
    .querySelectorAll('.monaco-pane-view .pane-header')[0];
  assert.equal(restoredPane.classList.contains('rb-database-explorer-toolbar-hidden'), true);
  const restoredOptions = restored.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  restoredOptions.listeners.get('click')({ stopPropagation() {} });
  const restoredMenu = restored.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const restore = restoredMenu.children.find(child => child.textContent === 'Show Toolbar');
  assert.equal(restore.attributes.get('aria-checked'), 'false');
  restore.listeners.get('click')();
  assert.equal(restoredPane.classList.contains('rb-database-explorer-toolbar-hidden'), false);
});

test('empty DataGrip Explorer replaces tree rows with grouped quick actions and restores the live tree', async () => {
  const errors = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    sidebarPaneTitles: ['Database Explorer'],
    onNotificationError: error => errors.push(error),
  });
  await flush();
  const host = workbench.nativeDatabaseTreeContainer;
  assert.equal(host.querySelector('.rb-database-quick-start'), undefined);
  workbench.updateContext('rocketbrain.databaseQuickStart', true);
  await flush();
  const quick = host.querySelector('.rb-database-quick-start');
  assert.ok(quick);
  assert.equal(host.classList.contains('rb-database-quick-start-host'), true);
  assert.deepEqual(quick.children.map(group => [group.children[0].textContent,
    ...group.children.slice(1).map(button => button.attributes.get('aria-label'))]), [
    ['Create Data Source', 'PostgreSQL', 'MySQL', 'Microsoft SQL Server', 'All Data Sources'],
    ['Connect to Cloud Provider', 'Google Cloud', 'AWS', 'Azure Cloud Explorer'],
    ['Explore Demo Databases', 'Demo PostgreSQL', 'Demo MySQL', 'Demo SQLite'],
  ]);
  assert.equal(quick.children[1].children[1].disabled, true);
  assert.equal(quick.children[2].children[1].disabled, true);
  assert.equal(quick.children[2].children.at(-1).disabled, false);
  quick.children[0].children[1].click();
  await flush();
  assert.ok(workbench.events.some(event => event[0] === 'command' &&
    event[1] === 'rocketbrain.desktop.dataSourcesDialog' && event[2]?.engine === 'PostgreSQL'));
  assert.match(String(errors.at(-1)), /Data Sources and Drivers is unavailable/);
  quick.children[0].children.at(-1).click();
  await flush();
  assert.ok(workbench.events.some(event => event[0] === 'command' &&
    event[1] === 'rocketbrain.desktop.allDataSourcesMenu'));
  workbench.updateContext('rocketbrain.databaseQuickStart', false);
  await flush();
  assert.equal(host.querySelector('.rb-database-quick-start'), undefined);
  assert.equal(host.classList.contains('rb-database-quick-start-host'), false);
  workbench.updateContext('rocketbrain.databaseQuickStart', true);
  await flush();
  assert.equal(host.querySelector('.rb-database-quick-start'), quick);
  workbench.button('Java Mode').click();
  await flush();
  assert.equal(host.querySelector('.rb-database-quick-start'), undefined);
});

test('Project Group Tabs switches the header selector to real view tabs and restores the choice', async () => {
  const selections = [];
  const externalCommands = {
    'rocketbrain.project.getView': () => 'packages',
    'rocketbrain.project.selectView': id => { selections.push(id); return id; },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands });
  await flush();
  const title = workbench.toolHeader('sidebar');
  const switcher = title.children.find(child => child.className === 'rb-project-view-switcher');
  assert.ok(switcher);
  assert.equal(title.classList.contains('rb-project-view-header'), true);
  assert.equal(switcher.children[0].textContent, 'Packages');
  assert.equal(switcher.children[0].hidden, false);
  assert.equal(switcher.children[1].hidden, true);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.showProjectViewList'), false,
    'Alt+Down is inactive while Group Tabs is enabled');
  switcher.children[0].click();
  const list = () => workbench.root.children.find(child => child.className === 'rb-project-view-list');
  assert.deepEqual(list().children.map(child => child.textContent),
    ['Project', 'Packages', 'Project Files', 'Open Files']);
  list().children[2].click();
  await flush();
  assert.deepEqual(selections, ['projectFiles']);
  assert.equal(switcher.children[0].textContent, 'Project Files');
  assert.equal(list(), undefined);

  const options = title.children.find(child => child.className.includes('rb-tool-header-options'));
  options.click();
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const groupTabs = () => menu().children.find(row => row.children[0]?.textContent === 'Group Tabs').children[0];
  assert.equal(groupTabs().attributes.get('aria-checked'), 'true');
  groupTabs().click();
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectGroupTabs.v1'), 'false');
  assert.equal(workbench.contextValue('rocketbrain.project.groupTabs'), false);
  assert.equal(switcher.children[0].hidden, true);
  assert.equal(switcher.children[1].hidden, false);
  assert.deepEqual(switcher.children[1].children.map(child => child.attributes.get('aria-selected')),
    ['false', 'false', 'true', 'false']);
  switcher.children[1].children[3].click();
  await flush();
  assert.deepEqual(selections, ['projectFiles', 'openFiles']);
  assert.equal(switcher.children[1].children[3].attributes.get('aria-selected'), 'true');
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.showProjectViewList'), true);
  assert.equal(list().children[3].attributes.get('aria-checked'), 'true');
  list().children[0].click();
  await flush();
  assert.equal(switcher.children[1].children[0].attributes.get('aria-selected'), 'true');
  await workbench.commands.executeCommand('rocketbrain.desktop.projectViewChanged', 'packages');
  assert.equal(switcher.children[1].children[1].attributes.get('aria-selected'), 'true');
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.projectViewChanged', 'foreign'), false);
  assert.equal(switcher.children[1].children[1].attributes.get('aria-selected'), 'true');

  const restarted = createWorkbench('intellij', false, 1, [], {
    profileStorage: workbench.profileStorage, externalCommands,
  });
  await flush();
  if (!restarted.visible.has(0)) { restarted.button('Project').click(); await flush(); }
  const restored = restarted.toolHeader('sidebar').children.find(child => child.className === 'rb-project-view-switcher');
  assert.equal(restored.children[1].hidden, false);
  assert.equal(restarted.contextValue('rocketbrain.project.groupTabs'), false);
  assert.equal(restored.children[1].children[1].attributes.get('aria-selected'), 'true');
  restarted.button('Database Mode').click();
  await flush();
  assert.equal(restored.hidden, true);
  assert.equal(restarted.toolHeader('sidebar').classList.contains('rb-project-view-header'), false);
});

test('detached Project keeps the same Group Tabs switcher and view selection', async () => {
  const selections = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.project.getView': () => 'project',
    'rocketbrain.project.selectView': id => { selections.push(id); return id; },
  } });
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu().children.find(row => row.children[0]?.textContent === 'Group Tabs').children[0].click();
  options.click();
  menu().children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[2].click();
  await flush();
  const overlay = workbench.root.children.find(child => child.className.includes('rb-project-undock'));
  assert.ok(overlay);
  const switcher = overlay.children[0].children.find(child => child.className === 'rb-project-view-switcher');
  assert.equal(switcher.children[0].hidden, true);
  assert.equal(switcher.children[1].hidden, false);
  switcher.children[1].children[2].click();
  await flush();
  assert.deepEqual(selections, ['projectFiles']);
  assert.equal(switcher.children[1].children[2].attributes.get('aria-selected'), 'true');
});

test('Project Options shows the observed View Mode order and restores dock modes', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const modeRow = () => popup().children.find(child => child.children[0]?.textContent === 'View Mode');
  const choices = () => modeRow().children[1].children;
  options.click();
  assert.deepEqual(popup().children.map(row => (row.children[0] ?? row).textContent),
    ['Behavior', 'Appearance', 'Sort By', 'Edit Scopes', 'Speed Search', 'Group Tabs', 'View Mode',
      'Move to', 'Resize', 'Remove from Sidebar', 'Help']);
  modeRow().children[0].listeners.get('mouseenter')();
  assert.equal(modeRow().children[1].hidden, false);
  assert.deepEqual(choices().map(item => item.textContent),
    ['Dock Pinned', 'Dock Unpinned', 'Undock', 'Float', 'Window']);
  assert.deepEqual(choices().map(item => item.attributes.get('aria-checked')),
    ['true', 'false', 'false', 'false', 'false']);
  assert.deepEqual(choices().map(item => item.disabled), [undefined, undefined, undefined, undefined, undefined]);
  choices()[1].click();
  await flush();
  assert.equal(popup(), undefined);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'dock-unpinned');
  assert.equal(JSON.parse(workbench.profileStorage.get('rocketbrain.workbench.layoutState.java')).projectViewMode,
    'dock-unpinned');
  workbench.focus('workbench.parts.editor');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(workbench.visible.has(0), false, 'Project closes after focus leaves Dock Unpinned');
  assert.ok(workbench.button('Project'), 'the tool bar retains the Project button');
  const unpinnedProfile = new Map(workbench.profileStorage);
  const restoredUnpinned = createWorkbench('intellij', false, 1, [], { profileStorage: unpinnedProfile });
  await flush(); await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(restoredUnpinned.visible.has(0), false);
  restoredUnpinned.button('Project').click();
  restoredUnpinned.focus('workbench.parts.sidebar', 'rocketbrain.project');
  await flush();
  assert.equal(restoredUnpinned.visible.get(0), 'workbench.view.extension.rocketbrain');
  restoredUnpinned.root.listeners.get('pointerdown')({ target: restoredUnpinned.part('workbench.parts.editor') });
  assert.equal(restoredUnpinned.visible.has(0), false,
    'clicking code hides Dock Unpinned even when editor focus did not change');
  restoredUnpinned.button('Project').click();
  restoredUnpinned.focus('workbench.parts.sidebar', 'rocketbrain.project');
  await flush();
  const restoredUnpinnedOptions = restoredUnpinned.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  restoredUnpinnedOptions.click();
  const restoredUnpinnedPopup = restoredUnpinned.root.children.find(child =>
    child.className === 'rb-tool-window-context-menu');
  assert.equal(restoredUnpinnedPopup.children.find(row => row.children[0]?.textContent === 'View Mode')
    .children[1].children[1].attributes.get('aria-checked'), 'true',
    'the same Project mode remains selected after a profile restart');
  workbench.button('Project').click();
  await flush();
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  options.click();
  modeRow().children[0].listeners.get('mouseenter')();
  assert.equal(choices()[1].attributes.get('aria-checked'), 'true');
  choices()[0].click();
  await flush();
  workbench.focus('workbench.parts.editor');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain',
    'Dock Pinned remains visible when the editor gains focus');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'dock-pinned');
  const restarted = createWorkbench('intellij', false, 1, [], { profileStorage: workbench.profileStorage });
  await flush();
  const restoredOptions = restarted.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  restoredOptions.click();
  const restoredPopup = restarted.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  assert.equal(restoredPopup.children.find(row => row.children[0]?.textContent === 'View Mode')
    .children[1].children[0].attributes.get('aria-checked'), 'true');
  await restarted.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(restarted.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'dock-pinned');
});

test('Project Options keyboard reaches View Mode, selects a mode, and returns focus on Escape', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const key = name => workbench.documentListeners.get('keydown')({key: name,
    preventDefault() {}, stopPropagation() {}});
  options.click();
  const rows = popup().children;
  assert.equal(workbench.activeElement, rows[0].children[0]);
  for (let index = 0; index < 6; index++) key('ArrowDown');
  const viewMode = rows.find(row => row.children[0]?.textContent === 'View Mode');
  assert.equal(workbench.activeElement, viewMode.children[0]);
  key('ArrowRight');
  assert.equal(viewMode.children[1].hidden, false);
  assert.equal(workbench.activeElement, viewMode.children[1].children[0]);
  key('ArrowDown');
  assert.equal(workbench.activeElement, viewMode.children[1].children[1]);
  key('ArrowLeft');
  assert.equal(viewMode.children[1].hidden, true);
  assert.equal(workbench.activeElement, viewMode.children[0]);
  key('ArrowRight'); key('ArrowDown'); key('Enter');
  await flush();
  assert.equal(popup(), undefined);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'dock-unpinned');
  options.click();
  key('End');
  assert.equal(workbench.activeElement.textContent, 'Help');
  key('ArrowDown');
  assert.equal(workbench.activeElement.textContent, 'Behavior');
  key('ArrowUp');
  assert.equal(workbench.activeElement.textContent, 'Help');
  key('Home');
  assert.equal(workbench.activeElement.textContent, 'Behavior');
  key('Escape');
  assert.equal(popup(), undefined);
  assert.equal(workbench.activeElement, options);
});

test('Project header keeps Behavior, Appearance and Sort By in scoped submenus', async () => {
  const requests = [];
  let state = { viewMode: 'project', groups: {
    behavior: [{ id: 'previewTab', label: 'Enable Preview Tab', kind: 'checkbox', checked: false, enabled: true },
      { id: 'alwaysSelectOpenedFile', label: 'Always Select Opened File', kind: 'checkbox', checked: false, enabled: true }],
    appearance: [{ id: 'fileDetails', label: 'File Details', kind: 'checkbox', checked: false, enabled: true }],
    sortBy: [{ id: 'name', label: 'Name', kind: 'radio', checked: true, enabled: true },
      { id: 'type', label: 'Type', kind: 'radio', checked: false, enabled: true },
      { id: 'foldersOnTop', label: 'Folders Always on Top', kind: 'checkbox', checked: true, enabled: true }],
  } };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.project.optionState': () => state,
    'rocketbrain.project.applyOption': request => {
      requests.push(request);
      assert.equal(request.expectedViewMode, 'project');
      const current = state.groups[request.group].find(item => item.id === request.id);
      assert.equal(current.checked, request.expectedChecked);
      state = { ...state, groups: { ...state.groups,
        [request.group]: state.groups[request.group].map(item => ({ ...item,
          checked: request.group === 'sortBy' && current.kind === 'radio' && item.kind === 'radio'
            ? item.id === request.id
            : item.id === request.id ? !item.checked : item.checked })) } };
      return state;
    },
  } });
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const row = title => popup().children.find(item => item.children[0]?.textContent === title);
  const key = name => workbench.documentListeners.get('keydown')({ key: name,
    preventDefault() {}, stopPropagation() {} });
  options.click(); await flush();
  assert.equal(workbench.activeElement, row('Behavior').children[0]);
  key('ArrowRight');
  assert.equal(row('Behavior').children[1].hidden, false);
  assert.equal(workbench.activeElement.textContent, 'Enable Preview Tab');
  key('ArrowDown');
  assert.equal(workbench.activeElement.textContent, 'Always Select Opened File');
  key('ArrowLeft');
  assert.equal(workbench.activeElement, row('Behavior').children[0]);
  row('Behavior').children[1].children[0].click(); await flush();
  assert.ok(popup(), 'a checkbox change stays in the same Project menu');
  assert.equal(row('Behavior').children[1].children[0].attributes.get('aria-checked'), 'true');
  row('Appearance').children[0].click();
  assert.equal(row('Behavior').children[1].hidden, true);
  assert.equal(row('Appearance').children[1].hidden, false);
  row('Appearance').children[1].children[0].click(); await flush();
  assert.equal(row('Appearance').children[1].children[0].attributes.get('aria-checked'), 'true');
  row('Sort By').children[0].click();
  row('Sort By').children[1].children[1].click(); await flush();
  assert.deepEqual(row('Sort By').children[1].children.map(item => item.attributes.get('aria-checked')),
    ['false', 'true', 'true']);
  row('Sort By').children[1].children[2].click(); await flush();
  assert.deepEqual(row('Sort By').children[1].children.map(item => item.attributes.get('aria-checked')),
    ['false', 'true', 'false']);
  assert.deepEqual(requests.map(request => [request.group, request.id]),
    [['behavior', 'previewTab'], ['appearance', 'fileDetails'], ['sortBy', 'type'],
      ['sortBy', 'foldersOnTop']]);
  assert.equal(workbench.events.some(event => event[0] === 'command' &&
    event[1] === 'rocketbrain.project.options'), false, 'header must not open the palette Quick Pick');
  key('Escape');
  assert.ok(popup(), 'first Escape returns to the parent menu row');
  assert.equal(workbench.activeElement, row('Sort By').children[0]);
  key('Escape');
  assert.equal(popup(), undefined);
  assert.equal(workbench.activeElement, options);
});

test('Project Appearance File Nesting opens its dialog and separates Cancel from OK', async () => {
  let settings = {enabled: false, rules: [{parentSuffix: '.ts', childSuffixes: ['.js', '.js.map']}]};
  const saves = [];
  const workbench = createWorkbench('intellij', false, 1, [], {externalCommands: {
    'rocketbrain.project.optionState': () => ({viewMode: 'project', groups: {
      behavior: [], appearance: [{id: 'fileDetails', label: 'File Details', kind: 'checkbox', checked: false, enabled: true}],
      sortBy: [],
    }}),
    'rocketbrain.project.fileNestingState': () => settings,
    'rocketbrain.project.saveFileNesting': request => {
      saves.push(JSON.parse(JSON.stringify(request)));
      settings = request.settings;
      return settings;
    },
  }});
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'File Nesting');
  const button = (scope, label) => descendants(scope).find(item => item.tag === 'button' && item.textContent === label);
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const open = async () => {
    options.click(); await flush();
    const popup = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
    const appearance = popup.children.find(item => item.children[0]?.textContent === 'Appearance');
    appearance.children[0].click();
    button(appearance.children[1], 'File Nesting…').click(); await flush(); await flush();
    return dialog();
  };
  let current = await open();
  assert.ok(current);
  assert.equal(descendants(current).find(item => item.attributes.get('aria-label') ===
    'Show files with the same names as nested').checked, false);
  button(current, 'Cancel').click();
  assert.equal(dialog(), undefined);
  assert.deepEqual(saves, []);
  current = await open();
  const enabled = descendants(current).find(item => item.attributes.get('aria-label') ===
    'Show files with the same names as nested');
  enabled.checked = true; enabled.listeners.get('change')();
  button(current, 'Add').click();
  const parent = descendants(current).find(item => item.attributes.get('aria-label') === 'Parent file suffix 2');
  const children = descendants(current).find(item => item.attributes.get('aria-label') === 'Child file suffixes 2');
  parent.value = '.scss'; parent.listeners.get('input')();
  children.value = '.css, .css.map'; children.listeners.get('input')();
  button(current, 'OK').click(); await flush(); await flush();
  assert.equal(dialog(), undefined);
  assert.deepEqual(saves[0], {expected: {enabled: false, rules: [{parentSuffix: '.ts',
    childSuffixes: ['.js', '.js.map']}]}, settings: {enabled: true, rules: [
    {parentSuffix: '.ts', childSuffixes: ['.js', '.js.map']},
    {parentSuffix: '.scss', childSuffixes: ['.css', '.css.map']},
  ]}});
  current = await open();
  assert.equal(descendants(current).find(item => item.attributes.get('aria-label') ===
    'Show files with the same names as nested').checked, true);
  button(current, 'Cancel').click();
});

test('Project Sort By submenu flips above a bottom row and scrolls in a short viewport', async () => {
  let resolveState;
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.project.optionState': () => new Promise(resolve => { resolveState = resolve; }),
  } });
  await flush();
  const viewport = workbench.root.ownerDocument.defaultView;
  viewport.innerHeight = 240;
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  const popup = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const sortBy = popup.children.find(row => row.children[0]?.textContent === 'Sort By');
  let rowTop = 176;
  sortBy.children[0].getBoundingClientRect = () => ({ top: rowTop, bottom: rowTop + 27 });
  const submenu = sortBy.children[1];
  Object.defineProperty(submenu, 'scrollHeight', { get() { return this.children.length * 27 + 8; } });
  const key = name => workbench.documentListeners.get('keydown')({ key: name,
    preventDefault() {}, stopPropagation() {} });
  sortBy.children[0].focus();
  key('ArrowRight');
  assert.equal(submenu.style.top, '-4px', 'the loading row fits below its parent');
  resolveState({ viewMode: 'project', groups: {
    behavior: [], appearance: [], sortBy: [
      { id: 'name', label: 'Name', kind: 'radio', checked: true, enabled: true },
      { id: 'type', label: 'Type', kind: 'radio', checked: false, enabled: true },
      { id: 'modified', label: 'Modification Time', kind: 'radio', checked: false, enabled: true },
      { id: 'manual', label: 'Manual', kind: 'radio', checked: false, enabled: true },
      { id: 'foldersOnTop', label: 'Folders Always on Top', kind: 'checkbox', checked: true, enabled: true },
    ],
  } });
  await flush();
  assert.equal(submenu.children.length, 5);
  assert.equal(submenu.style.maxHeight, '168px');
  assert.equal(submenu.style.top, '-112px', 'five rows flip upward to remain inside the viewport');
  viewport.innerHeight = 150;
  rowTop = 70;
  workbench.windowListeners.get('resize')();
  assert.equal(submenu.style.maxHeight, '105px', 'a short viewport caps submenu height');
  assert.equal(submenu.style.top, '-62px', 'the scrollable menu stays eight pixels from the top');
  const css = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  assert.match(css, /\.rb-tool-window-context-submenu\.rb-project-option-submenu\s*\{[^}]*overflow-y:\s*auto/s);
  key('Escape');
  key('Escape');
  assert.equal(workbench.windowListeners.has('resize'), false, 'closing the menu removes its resize listener');
});

test('Project Options does not show editable values when the Project extension is unavailable', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  options.click(); await flush();
  const behavior = popup().children.find(row => row.children[0]?.textContent === 'Behavior');
  behavior.children[0].click();
  assert.equal(behavior.children[1].children[0].textContent, 'Project options unavailable');
  assert.equal(behavior.children[1].children[0].disabled, true);
  assert.ok(popup(), 'the user can still leave the Project menu');
});

test('Project Edit Scopes entry opens an editor with cancel, save, and a selectable scope view', async () => {
  const saved = [], selected = [];
  let scopes = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.project.getView': () => selected.at(-1) || 'projectFiles',
    'rocketbrain.project.scopeState': () => ({ scopes, viewMode: 'projectFiles' }),
    'rocketbrain.project.saveScopes': next => {
      scopes = next.map(scope => ({ ...scope, include: [...scope.include], exclude: [...scope.exclude] }));
      saved.push(scopes); return { scopes, viewMode: 'projectFiles' };
    },
    'rocketbrain.project.selectView': id => { selected.push(id); return id; },
  } });
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const dialog = () => workbench.root.children.find(child => child.className.includes('rb-scopes-backdrop'))?.children[0];
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const control = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const open = () => { options.click(); popup().children.find(row => row.textContent === 'Edit Scopes').click(); };
  open(); await flush();
  assert.equal(dialog().attributes.get('aria-modal'), 'true');
  button('Add Scope').click();
  control('Name').value = 'Cancelled'; control('Name').listeners.get('input')();
  button('Cancel').click();
  assert.equal(dialog(), undefined);
  assert.equal(saved.length, 0);
  open(); await flush();
  button('Add Scope').click();
  dialog().listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(dialog(), undefined);
  assert.equal(saved.length, 0);
  open(); await flush();
  button('Add Scope').click();
  control('Name').value = 'Tests'; control('Name').listeners.get('input')();
  control('Include patterns').value = 'file:src/test//*'; control('Include patterns').listeners.get('input')();
  button('Apply').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.equal(saved.length, 1);
  assert.equal(saved[0][0].name, 'Tests');
  assert.deepEqual(saved[0][0].include, ['file:src/test//*']);
  const switcher = workbench.toolHeader('sidebar').children.find(child => child.className === 'rb-project-view-switcher');
  assert.equal(switcher.children[0].textContent, 'Project Files');
  switcher.children[0].click();
  const viewList = workbench.root.children.find(child => child.className === 'rb-project-view-list');
  assert.deepEqual(viewList.children.map(child => child.textContent).slice(-1), ['Tests']);
  viewList.children.at(-1).click(); await flush();
  assert.equal(selected.length, 1);
  assert.equal(selected[0], saved[0][0].id);
  assert.equal(switcher.children[0].textContent, 'Tests');
  await workbench.commands.executeCommand('rocketbrain.desktop.projectScopesChanged',
    [{ id: saved[0][0].id, label: 'Renamed Tests' }]);
  assert.equal(switcher.children[0].textContent, 'Renamed Tests');
  options.click();
  popup().children.find(row => row.children[0]?.textContent === 'Group Tabs').children[0].click();
  assert.equal(switcher.children[1].children.at(-1).textContent, 'Renamed Tests');
});

test('Project Speed Search focuses its tree before opening the native list finder', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  const popup = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  popup.children.find(row => row.textContent === 'Speed Search').click();
  await flush();
  const commands = workbench.events.filter(event => event[0] === 'command').map(event => event[1]);
  assert.ok(commands.indexOf('rocketbrain.project.focus') >= 0);
  assert.ok(commands.indexOf('rocketbrain.project.focus') < commands.indexOf('list.find'));
  assert.equal(workbench.root.children.some(child => child.className === 'rb-tool-window-context-menu'), false);
});

test('Project Resize changes its docked edge and Help opens the documented reference', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  options.click();
  const resize = popup().children.find(row => row.children[0]?.textContent === 'Resize');
  assert.deepEqual(resize.children[1].children.map(item => item.textContent),
    ['Stretch to Left', 'Stretch to Right']);
  resize.children[0].click();
  assert.equal(resize.children[1].hidden, false);
  resize.children[1].children[1].click();
  assert.deepEqual(workbench.events.filter(event => event[0] === 'resize').at(-1),
    ['resize', 'workbench.parts.sidebar', 40, 0]);
  options.click();
  popup().children.find(row => row.textContent === 'Help').click();
  await flush();
  const opened = workbench.events.filter(event => event[0] === 'command' && event[1] === 'vscode.open').at(-1);
  assert.equal(opened[2].toString(), 'https://www.jetbrains.com/help/idea/project-tool-window.html');
});

test('Project removal survives restart and View Tool Windows or Alt+1 restores the rail button', async () => {
  const profileStorage = new Map();
  let workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  await flush();
  const remove = async () => {
    workbench.button('Project').listeners.get('contextmenu')({ clientX: 24, clientY: 80,
      preventDefault() {}, stopPropagation() {} });
    workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu')
      .children.find(child => child.textContent === 'Remove from Sidebar').click();
    await flush();
  };
  await remove();
  assert.equal(workbench.button('Project').hidden, true);
  assert.equal(profileStorage.get('rocketbrain.workbench.projectRemovedFromSidebar.v1'), 'true');
  workbench.button('More Tools').click();
  await flush();
  assert.equal(workbench.events.filter(event => event[0] === 'pick' &&
    event[1] === 'Select a tool window').at(-1)[2].includes('Project'), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.switchEditorOrTool');
  assert.equal(workbench.picker.items.some(item => item.label === 'Project'), false);
  workbench.picker.hide();
  workbench = createWorkbench('intellij', false, 1, [], { profileStorage });
  await flush();
  assert.equal(workbench.button('Project').hidden, true);
  assert.equal(workbench.visible.has(0), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.toolWindow.0');
  assert.equal(workbench.button('Project').hidden, false);
  await remove();
  await workbench.commands.executeCommand('rocketbrain.desktop.focusProjectToolWindow');
  assert.equal(workbench.button('Project').hidden, false);
  assert.equal(profileStorage.get('rocketbrain.workbench.projectRemovedFromSidebar.v1'), 'false');
});

test('Database Explorer keeps one live tree through five view modes and restores its own bounds', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const choices = () => popup().children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children;
  const choose = async index => { options.click(); choices()[index].click(); await flush(); };
  options.click();
  assert.deepEqual(choices().map(item => item.textContent),
    ['Dock Pinned', 'Dock Unpinned', 'Undock', 'Float', 'Window']);
  assert.deepEqual(choices().map(item => item.attributes.get('aria-checked')),
    ['true', 'false', 'false', 'false', 'false']);
  choices()[1].click();
  await flush();
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseToolWindowViewMode.v1'), 'dock-unpinned');
  workbench.focus('workbench.parts.editor');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(workbench.visible.has(0), false);
  workbench.button('Database Explorer').click();
  await flush();
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain-database');
  await choose(2);
  const overlay = workbench.root.children.find(child => child.className.includes('rb-database-detached'));
  assert.ok(overlay);
  assert.equal(workbench.databaseTree.node.parentElement, overlay.children[1]);
  assert.equal(workbench.databaseTree.visible, true);
  assert.equal(workbench.visible.has(0), false);
  workbench.focus('workbench.parts.editor');
  await flush();
  assert.equal(workbench.databaseTree.node.parentElement, workbench.nativeDatabaseTreeContainer);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseDetachedOpen.v1'), 'false');
  workbench.button('Database Explorer').click();
  await flush();
  assert.ok(workbench.root.children.some(child => child.className.includes('rb-database-detached')));
  workbench.root.children.find(child => child.className.includes('rb-database-detached'))
    .children[0].children[2].click();
  choices()[3].click();
  await flush();
  assert.equal(workbench.auxiliaryWindows.length, 1);
  assert.equal(workbench.auxiliaryWindows[0].options.alwaysOnTop, true);
  assert.equal(workbench.databaseTree.node.parentElement,
    workbench.auxiliaryWindows[0].container.children[0].children[1]);
  workbench.auxiliaryWindows[0].container.children[0].children[0].children[2].click();
  choices()[4].click();
  await flush();
  assert.equal(workbench.auxiliaryWindows.length, 2);
  assert.equal(workbench.auxiliaryWindows[1].options.nativeTitlebar, true);
  assert.deepEqual(JSON.parse(workbench.profileStorage.get('rocketbrain.workbench.databaseDetachedBounds.v1')),
    { x: 100, y: 100, width: 440, height: 800 });
  const restarted = createWorkbench('datagrip', false, 1, [], {
    profileStorage: new Map(workbench.profileStorage),
  });
  await flush();
  assert.equal(restarted.auxiliaryWindows.length, 1);
  assert.equal(restarted.databaseTree.node.parentElement.className, 'rb-project-detached-body');
  assert.equal(restarted.profileStorage.get('rocketbrain.workbench.databaseToolWindowViewMode.v1'), 'window');
  workbench.auxiliaryWindows[1].container.children[0].children[0].children[2].click();
  choices()[0].click();
  await flush();
  assert.equal(workbench.databaseTree.node.parentElement, workbench.nativeDatabaseTreeContainer);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseToolWindowViewMode.v1'), 'dock-pinned');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), undefined);
  await workbench.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseToolWindowViewMode.v1'), 'dock-pinned');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseDetachedOpen.v1'), 'false');
});

test('Database Explorer detached host failure restores its prior live tree and selected mode', async () => {
  const failures = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    failAuxiliaryOpen: options => options.alwaysOnTop === false,
    onNotificationError: error => failures.push(error),
  });
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const choices = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu')
    .children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children;
  options.click(); choices()[3].click(); await flush();
  workbench.auxiliaryWindows[0].container.children[0].children[0].children[2].click();
  choices()[4].click(); await flush();
  assert.equal(failures.length, 1);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseToolWindowViewMode.v1'), 'float');
  assert.equal(workbench.databaseTree.node.parentElement,
    workbench.auxiliaryWindows[1].container.children[0].children[1]);
  assert.equal(workbench.nativeDatabaseTreeContainer.children.length, 0);
});

test('Database Explorer in an auxiliary window retains its table double-click action', async () => {
  const opened = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    externalCommands: { 'rocketbrain.openSelectedTable': () => opened.push('table') },
  });
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu')
    .children.find(child => child.children[0]?.textContent === 'View Mode').children[1].children[3].click();
  await flush();
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.databases');
  workbench.updateContext('rocketbrain.databaseObjectDataSelected', true);
  const table = { getAttribute: key => key === 'aria-selected' ? 'true' : null,
    querySelector: selector => selector.includes('.codicon-table') ? {} : null };
  const target = { closest: selector => selector === '.monaco-list-row' ? table : null };
  workbench.auxiliaryWindows[0].container.listeners.get('dblclick')({ button: 0, target });
  await flush();
  assert.deepEqual(opened, ['table']);
  workbench.auxiliaryWindows[0].closeByUser();
  await flush();
  assert.equal(workbench.auxiliaryWindows[0].container.listeners.has('dblclick'), false);
});

test('Run View Mode preserves its webview in Dock modes and offers all five modes', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  workbench.button('Run').click();
  await flush();
  const options = workbench.toolHeader('panel').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const choices = () => popup().children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children;
  options.click();
  assert.deepEqual(choices().map(item => item.disabled),
    [undefined, undefined, undefined, undefined, undefined]);
  choices()[1].click();
  await flush();
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runToolWindowViewMode.v1'), 'dock-unpinned');
  assert.ok(workbench.events.some(event => event[0] === 'open-view' && event[1] === 'rocketbrain.java.runTool'));
  workbench.focus('workbench.parts.editor');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(workbench.visible.has(1), false);
  workbench.button('Run').click();
  await flush();
  options.click(); choices()[0].click(); await flush();
  workbench.focus('workbench.parts.editor');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(workbench.visible.get(1), 'workbench.view.extension.rocketbrain-java-run');
  await workbench.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runToolWindowViewMode.v1'), 'dock-pinned');
});

test('Run Float uses live extension state and controls the owned session through the detached bridge', async () => {
  let revision = 1;
  let session = { id: 'run-1', label: 'Example', state: 'Running', output: 'first line\n', canStop: true, canRerun: false };
  const actions = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.runTool.snapshot': request => request?.afterRevision === revision
      ? { revision, unchanged: true }
      : { revision, preferred: 'run-1', sessions: [session] },
    'rocketbrain.java.runTool.action': message => {
      actions.push(message);
      if (message.action === 'stop') session = { ...session, state: 'Stopping', canStop: false };
      revision++;
    },
  } });
  await flush();
  workbench.button('Run').click();
  await flush();
  const options = workbench.toolHeader('panel').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  const choices = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu')
    .children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children;
  choices[3].click();
  await flush();
  assert.equal(workbench.auxiliaryWindows.length, 1);
  const shell = workbench.auxiliaryWindows[0].container.children[0];
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const find = className => descendants(shell).find(element => element.className.split(' ').includes(className));
  assert.equal(find('rb-run-detached-output').textContent, 'first line\n');
  assert.equal(find('rb-run-detached-status').textContent, 'Example · Running');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runDetachedOpen.v1'), 'true');
  assert.equal(workbench.visible.has(1), false, 'the docked webview is hidden while the live host is open');
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.focusRunToolWindow'), true);
  workbench.button('Run Java').click(); await flush();
  assert.equal(workbench.visible.has(1), false, 'a new run keeps the detached host visible');
  session = { ...session, output: 'first line\nsecond line\n' }; revision++;
  await new Promise(resolve => setTimeout(resolve, 180));
  assert.equal(find('rb-run-detached-output').textContent, 'first line\nsecond line\n');
  descendants(shell).find(element => element.tag === 'button' && element.textContent === 'Stop session').click();
  await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(actions)), [{ action: 'stop', id: 'run-1' }]);
  session = { ...session, state: 'Finished', canStop: false, canRerun: true }; revision++;
  await new Promise(resolve => setTimeout(resolve, 180));
  descendants(shell).find(element => element.tag === 'button' && element.textContent === 'Rerun').click();
  await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(actions.at(-1))), { action: 'rerun', id: 'run-1' });
  workbench.auxiliaryWindows[0].closeByUser();
  await flush();
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runDetachedOpen.v1'), 'false');
  assert.equal(workbench.auxiliaryWindows[0].container.children.some(child =>
    child.className.includes('rb-run-detached')), false);
});

test('Run Undock covers the editor while active and restores from its rail button', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.runTool.snapshot': () => ({ revision: 1, preferred: 'one', sessions: [
      { id: 'one', label: 'Spring', state: 'Running', output: 'undocked output', canStop: true, canRerun: false },
    ] }),
  } });
  await flush();
  workbench.button('Run').click(); await flush();
  const options = workbench.toolHeader('panel').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu')
    .children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[2].click();
  await flush();
  let shell = workbench.root.children.find(child => child.className.includes('rb-run-detached'));
  assert.ok(shell);
  assert.equal(shell.classList.contains('rb-project-detached-bottom'), true);
  assert.equal(workbench.visible.has(1), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.hideActiveToolWindow');
  await flush();
  assert.equal(workbench.root.children.includes(shell), false);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runDetachedOpen.v1'), 'false');
  workbench.button('Run').click(); await flush();
  shell = workbench.root.children.find(child => child.className.includes('rb-run-detached'));
  assert.ok(shell);
  const editor = workbench.root.ownerDocument.createElement('div'); editor.className = 'monaco-editor';
  workbench.part('workbench.parts.editor').append(editor);
  workbench.root.listeners.get('pointerdown')({ target: editor });
  await flush();
  assert.equal(workbench.root.children.includes(shell), false);
});

test('Run Window restores its live session after a mode switch and remembers closed bounds', async () => {
  const profileStorage = new Map();
  const externalCommands = { 'rocketbrain.java.runTool.snapshot': () => ({ revision: 1, preferred: 'one',
    sessions: [{ id: 'one', label: 'Spring', state: 'Running', output: 'live output',
      canStop: true, canRerun: false }] }) };
  const workbench = createWorkbench('intellij', false, 1, [], { profileStorage, pick: 'Window', externalCommands });
  await flush();
  workbench.button('Run').click(); await flush();
  workbench.focus('workbench.parts.panel', 'rocketbrain.java.runTool');
  await workbench.commands.executeCommand('rocketbrain.desktop.activeToolViewMode');
  assert.equal(workbench.auxiliaryWindows.length, 1);
  assert.equal(profileStorage.get('rocketbrain.workbench.runToolWindowViewMode.v1'), 'window');
  assert.equal(profileStorage.get('rocketbrain.workbench.runDetachedOpen.v1'), 'true');
  workbench.button('Database Mode').click(); await flush();
  assert.equal(workbench.auxiliaryWindows[0].container.children.some(child =>
    child.className.includes('rb-run-detached')), false);
  assert.equal(profileStorage.get('rocketbrain.workbench.runDetachedOpen.v1'), 'true');
  workbench.button('Java Mode').click(); await flush();
  assert.equal(workbench.auxiliaryWindows.length, 2);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  assert.equal(descendants(workbench.auxiliaryWindows[1].container)
    .find(element => element.className.includes('rb-run-detached-output')).textContent, 'live output');
  workbench.auxiliaryWindows[1].closeByUser(); await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.runDetachedOpen.v1'), 'false');
  assert.ok(JSON.parse(profileStorage.get('rocketbrain.workbench.runDetachedBounds.v1')).width >= 200);
  const restarted = createWorkbench('intellij', false, 1, [], { profileStorage, externalCommands });
  await flush();
  assert.equal(restarted.auxiliaryWindows.length, 0, 'a user-closed Run window does not reopen by itself');
  restarted.button('Run').click(); await flush();
  assert.equal(restarted.auxiliaryWindows.length, 1);
  assert.equal(restarted.auxiliaryWindows[0].options.nativeTitlebar, true);
  restarted.auxiliaryWindows[0].closeByUser(); await flush();
});

test('Run detached mode rolls back to a working dock when its live host cannot open', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { pick: 'Window',
    failAuxiliaryOpen: options => options.nativeTitlebar,
    externalCommands: { 'rocketbrain.java.runTool.snapshot': () => ({ revision: 1, sessions: [] }) } });
  await flush();
  workbench.button('Run').click(); await flush();
  workbench.focus('workbench.parts.panel', 'rocketbrain.java.runTool');
  await assert.rejects(workbench.commands.executeCommand('rocketbrain.desktop.activeToolViewMode'),
    /Auxiliary window unavailable/);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runToolWindowViewMode.v1'), 'dock-pinned');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runDetachedOpen.v1'), 'false');
  assert.equal(workbench.auxiliaryWindows.length, 0);
  assert.equal(workbench.visible.get(1), 'workbench.view.extension.rocketbrain-java-run');
});

test('Run startup restores a working dock when a saved detached host lacks its bridge', async () => {
  const profileStorage = new Map([
    ['rocketbrain.workbench.runToolWindowViewMode.v1', 'window'],
    ['rocketbrain.workbench.runDetachedOpen.v1', 'true'],
  ]);
  const failures = [];
  const workbench = createWorkbench('intellij', false, 1, [], {
    profileStorage, onNotificationError: error => failures.push(error),
  });
  await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.runToolWindowViewMode.v1'), 'dock-pinned');
  assert.equal(profileStorage.get('rocketbrain.workbench.runDetachedOpen.v1'), 'false');
  assert.equal(workbench.auxiliaryWindows.length, 0);
  assert.equal(workbench.visible.get(1), 'workbench.view.extension.rocketbrain-java-run');
  assert.equal(failures.length, 1);
});

test('Window Active Tool Window View Mode reaches the Database Explorer host', async () => {
  const workbench = createWorkbench('datagrip', false, 1, [], { pick: 'Float' });
  await flush();
  assert.ok(workbench.menus.some(row => row.id?.id === 'RocketbrainActiveToolWindowMenu' &&
    row.item.command?.id === 'rocketbrain.desktop.activeToolViewMode'));
  await workbench.commands.executeCommand('rocketbrain.desktop.activeToolViewMode');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseToolWindowViewMode.v1'), 'float');
  assert.equal(workbench.auxiliaryWindows.length, 1);
  assert.ok(workbench.events.some(event => event[0] === 'pick' &&
    event[1] === 'Database Explorer View Mode' && event[2].length === 5));
});

test('Window View Mode targets a focused Run view with all five modes', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { pick: 'Dock Unpinned' });
  await flush();
  workbench.button('Run').click();
  await flush();
  workbench.focus('workbench.parts.panel', 'rocketbrain.java.runTool');
  await workbench.commands.executeCommand('rocketbrain.desktop.activeToolViewMode');
  assert.ok(workbench.events.some(event => event[0] === 'pick' &&
    event[1].startsWith('Run View Mode') &&
    JSON.stringify(event[2]) === JSON.stringify(['Dock Pinned', 'Dock Unpinned', 'Undock', 'Float', 'Window'])));
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runToolWindowViewMode.v1'), 'dock-unpinned');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), undefined);
});

test('Database Explorer detached mode is independent of Java while switching workspace modes', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu')
    .children.find(child => child.children[0]?.textContent === 'View Mode').children[1].children[3].click();
  await flush();
  assert.equal(workbench.auxiliaryWindows.length, 1);
  workbench.button('Java Mode').click();
  await flush();
  assert.equal(workbench.databaseTree.node.parentElement, workbench.nativeDatabaseTreeContainer);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseDetachedOpen.v1'), 'true');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), undefined);
  const javaExplorer = workbench.javaRightTools.children.find(child =>
    child.attributes.get('aria-label') === 'Database Explorer');
  javaExplorer.click(); await flush();
  assert.equal(workbench.visible.get(2), 'workbench.view.extension.rocketbrain-database');
  assert.equal(workbench.auxiliaryWindows.length, 1, 'the Java button uses its right dock');
  workbench.button('Database Mode').click();
  await flush();
  assert.equal(workbench.auxiliaryWindows.length, 2);
  assert.equal(workbench.databaseTree.node.parentElement,
    workbench.auxiliaryWindows[1].container.children[0].children[1]);
});

test('Project Space preview floats beside the selected row and opens a file only on request', async () => {
  const calls = [];
  const workbench = createWorkbench('intellij', false, 1, [], { rejectRawHtml: true,
    externalCommands: {
      'rocketbrain.project.previewOpen': () => calls.push('open'),
      'rocketbrain.project.previewDismissed': request => calls.push(['dismissed', request]),
    } });
  await flush();
  workbench.projectTree.node.className = 'monaco-list-row focused';
  workbench.projectTree.node.getBoundingClientRect = () => ({ left: 100, right: 300, top: 200, bottom: 220 });
  const request = { key: 'file:///Service.java', token: 1, title: 'Service.java',
    text: 'class Service {\n  String html = "<script>";\n}' };
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.projectSpacePreview', request), true);
  let popup = workbench.root.querySelector('.rb-project-space-preview');
  assert.ok(popup);
  assert.equal(popup.attributes.get('role'), 'dialog');
  assert.equal(popup.style.left, '312px');
  assert.equal(popup.style.top, '184px');
  assert.equal(popup.children[1].children.length, 3);
  assert.equal(popup.children[1].children[1].children[1].textContent, '  String html = "<script>";');
  assert.equal(workbench.events.some(event => event[0] === 'open-editor'), false);

  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.projectSpacePreview',
    { ...request, token: 2 }), true);
  assert.equal(workbench.root.querySelector('.rb-project-space-preview'), popup);
  workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.equal(workbench.root.querySelector('.rb-project-space-preview'), undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), ['dismissed', { key: request.key, token: 2 }]);

  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.projectSpacePreview', request), true);
  popup = workbench.root.querySelector('.rb-project-space-preview');
  popup.children[0].children[1].click();
  await flush();
  assert.equal(workbench.root.querySelector('.rb-project-space-preview'), undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['dismissed', { key: request.key, token: 2 }], 'open']);
  assert.equal(workbench.events.some(event => event[0] === 'open-editor'), false);
});

test('Project Space preview closes on outside click and when Java mode ends', async () => {
  const calls = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.project.previewDismissed': request => calls.push(request),
  } });
  await flush();
  const request = { key: 'file:///Service.java', token: 7, title: 'Service.java', text: 'class Service {}' };
  await workbench.commands.executeCommand('rocketbrain.desktop.projectSpacePreview', request);
  workbench.documentListeners.get('pointerdown')({ target: workbench.part('workbench.parts.editor') });
  await flush();
  assert.equal(workbench.root.querySelector('.rb-project-space-preview'), undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{ key: request.key, token: 7 }]);

  await workbench.commands.executeCommand('rocketbrain.desktop.projectSpacePreview', request);
  await workbench.commands.executeCommand('rocketbrain.desktop.closeProjectSpacePreview');
  assert.equal(workbench.root.querySelector('.rb-project-space-preview'), undefined);
  assert.equal(calls.length, 1, 'extension-initiated close must not notify itself');

  await workbench.commands.executeCommand('rocketbrain.desktop.projectSpacePreview', request);
  workbench.root.querySelector('.rb-project-space-preview').children[0].children[2].click();
  await flush();
  assert.equal(workbench.root.querySelector('.rb-project-space-preview'), undefined);
  assert.equal(calls.length, 2, 'Close button must release the extension preview state');

  await workbench.commands.executeCommand('rocketbrain.desktop.projectSpacePreview', request);
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  await flush();
  assert.equal(workbench.root.querySelector('.rb-project-space-preview'), undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1))), { key: request.key, token: 7 });
});

test('Java Show Usages uses a movable Workbench popup with scoped rows and exact action input', async () => {
  const inputs = [];
  const workbench = createWorkbench('intellij', false, 1, [], { rejectRawHtml: true,
    externalCommands: { 'rocketbrain.java.usagePopupInput': payload => inputs.push(payload) } });
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.showJavaUsagesPopup', {id: 31}), true);
  const popup = workbench.root.querySelector('.rb-java-usages-popup');
  assert.ok(popup);
  assert.equal(popup.attributes.get('role'), 'dialog');
  const update = {
    id: 31, revision: 1, busy: false, title: 'Usages of run · Found 2 usages',
    placeholder: 'Project Files', buttons: [
      {id: 'scope', label: 'Change search scope', hidden: false},
      {id: 'filter:java', label: 'Hide Java usages', hidden: false},
      {id: 'find', label: 'Show all results in Find', hidden: false}
    ], items: [
      {kind: 'usage', label: 'One.java', description: '4:3 · src/One.java', detail: '<script>call()</script>'},
      {kind: 'more', label: 'Show 100 more usages…', description: '2 of 102 visible', detail: ''}
    ]
  };
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.updateJavaUsagesPopup', update), true);
  assert.equal(popup.children[0].children[0].textContent, 'Usages of run · Found 2 usages');
  assert.equal(popup.children[2].children[0].children[2].textContent, '<script>call()</script>');
  assert.equal(popup.children[1].children[1].attributes.get('aria-pressed'), 'true');
  popup.children[1].children[1].click();
  popup.children[2].children[0].click();
  await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(inputs.slice(0, 2))), [
    {id: 31, revision: 1, action: 'button', buttonId: 'filter:java'},
    {id: 31, revision: 1, action: 'accept', index: 0}
  ]);
  const before = popup.style.left;
  popup.children[0].listeners.get('pointerdown')({button: 0, target: popup.children[0],
    clientX: 100, clientY: 100, preventDefault() {}});
  workbench.documentListeners.get('pointermove')({clientX: 180, clientY: 130});
  workbench.documentListeners.get('pointerup')();
  assert.notEqual(popup.style.left, before);
  workbench.documentListeners.get('keydown')({key: 'ArrowDown', target: popup,
    preventDefault() {}, stopPropagation() {}});
  assert.equal(popup.children[2].children[1].attributes.get('aria-selected'), 'true');
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.updateJavaUsagesPopup',
    {...update, revision: 2, items: update.items.map((item, index) =>
      index === 0 ? {...item, detail: 'refreshed snippet'} : item)}), true);
  assert.equal(popup.children[2].children[1].attributes.get('aria-selected'), 'true',
    'a snippet refresh must not move keyboard selection to another usage');
  workbench.documentListeners.get('keydown')({key: 'Enter', target: popup.children[2].children[1],
    preventDefault() {}, stopPropagation() {}});
  await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(inputs.at(-1))), {id: 31, revision: 2, action: 'accept', index: 1});
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.hideJavaUsagesPopup', {id: 31}), true);
  assert.equal(workbench.root.querySelector('.rb-java-usages-popup'), undefined);
  assert.equal(inputs.filter(input => input.action === 'hide').length, 0,
    'extension-originated hide must not echo a close event');
});

test('Java Show Usages leaves Enter on Scope, Find and Close to their focused buttons', async () => {
  const inputs = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.usagePopupInput': payload => inputs.push(payload)
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.showJavaUsagesPopup', {id: 41});
  await workbench.commands.executeCommand('rocketbrain.desktop.updateJavaUsagesPopup', {
    id: 41, revision: 1, busy: false, title: 'Usages of run · Found 1 usage', placeholder: '',
    buttons: [
      {id: 'scope', label: 'Change search scope', hidden: false},
      {id: 'filter:java', label: 'Hide Java usages', hidden: false},
      {id: 'find', label: 'Show all results in Find', hidden: false}
    ],
    items: [{kind: 'usage', label: 'Caller.java', description: '4:3', detail: 'run()'}]
  });
  const popup = workbench.root.querySelector('.rb-java-usages-popup');
  const enter = target => {
    let prevented = false;
    target.focus();
    workbench.documentListeners.get('keydown')({key: 'Enter', target,
      preventDefault() {prevented = true;}, stopPropagation() {}});
    return prevented;
  };
  const scope = popup.children[1].children[0];
  const filter = popup.children[1].children[1];
  const find = popup.children[1].children[2];
  const close = popup.children[0].children[1];
  for (const button of [scope, filter, find]) {
    const before = inputs.length;
    assert.equal(enter(button), false, 'the capture handler must leave native button Enter alone');
    assert.equal(inputs.length, before, 'Enter on a toolbar button must not jump to the selected usage');
    button.click();
  }
  assert.equal(enter(close), false);
  assert.deepEqual(JSON.parse(JSON.stringify(inputs)), [
    {id: 41, revision: 1, action: 'button', buttonId: 'scope'},
    {id: 41, revision: 1, action: 'button', buttonId: 'filter:java'},
    {id: 41, revision: 1, action: 'button', buttonId: 'find'}
  ]);
  close.click();
  await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(inputs.at(-1))), {id: 41, revision: 1, action: 'hide'});
  assert.equal(workbench.root.querySelector('.rb-java-usages-popup'), undefined);
});

test('Java Show Usages releases captured drag on cancel and ignores later pointer moves', async () => {
  const workbench = createWorkbench('intellij');
  await workbench.commands.executeCommand('rocketbrain.desktop.showJavaUsagesPopup', {id: 42});
  const popup = workbench.root.querySelector('.rb-java-usages-popup');
  const header = popup.children[0];
  const captured = new Set();
  header.setPointerCapture = id => captured.add(id);
  header.hasPointerCapture = id => captured.has(id);
  header.releasePointerCapture = id => captured.delete(id);
  const start = id => header.listeners.get('pointerdown')({
    button: 0, target: header, pointerId: id, clientX: 100, clientY: 100, preventDefault() {}
  });
  start(7);
  assert.equal(captured.has(7), true);
  const original = popup.style.left;
  workbench.documentListeners.get('pointermove')({pointerId: 8, clientX: 180, clientY: 130});
  assert.equal(popup.style.left, original, 'another pointer cannot move the captured popup');
  workbench.documentListeners.get('pointermove')({pointerId: 7, clientX: 180, clientY: 130});
  assert.notEqual(popup.style.left, original);
  workbench.documentListeners.get('pointercancel')({pointerId: 7});
  assert.equal(captured.has(7), false);
  const stopped = popup.style.left;
  workbench.documentListeners.get('pointermove')({pointerId: 7, clientX: 240, clientY: 130});
  assert.equal(popup.style.left, stopped, 'cancelled drag cannot resume');
  start(9);
  captured.delete(9);
  header.listeners.get('lostpointercapture')({pointerId: 9});
  workbench.documentListeners.get('pointermove')({pointerId: 9, clientX: 250, clientY: 130});
  assert.equal(popup.style.left, stopped, 'lost capture ends the drag');
  await workbench.commands.executeCommand('rocketbrain.desktop.hideJavaUsagesPopup', {id: 42});
});

test('Java Show Usages rejects stale or malformed data and closes when the mode changes', async () => {
  const inputs = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.usagePopupInput': payload => inputs.push(payload)
  } });
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.showJavaUsagesPopup', {id: 6}), true);
  const update = {id: 6, revision: 2, busy: true, title: 'Searching', placeholder: '',
    buttons: [{id: 'scope', label: 'Change search scope', hidden: false}], items: []};
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.updateJavaUsagesPopup', update), true);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.updateJavaUsagesPopup',
    {...update, revision: 1, title: 'Old results'}), false);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.updateJavaUsagesPopup',
    {...update, revision: 3, items: [{kind: 'usage', label: 'Bad', description: '', detail: 7}]}), false);
  assert.equal(workbench.root.querySelector('.rb-java-usages-popup').children[0].children[0].textContent, 'Searching');
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  await flush();
  assert.equal(workbench.root.querySelector('.rb-java-usages-popup'), undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(inputs)), [{id: 6, revision: 2, action: 'hide'}]);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.showJavaUsagesPopup', {id: 7}), false);
});

test('Project Undock moves one tree into an editor overlay and returns it on focus loss', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  const menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[2].click();
  await flush();
  const overlay = workbench.root.children.find(child => child.className.includes('rb-project-undock'));
  assert.ok(overlay);
  assert.equal(workbench.visible.has(0), false);
  assert.equal(workbench.projectTree.node.parentElement, overlay.children[1]);
  assert.equal(workbench.projectTree.visible, true);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'undock');
  workbench.focus('workbench.parts.titlebar');
  await flush();
  assert.ok(workbench.root.children.some(child => child.className.includes('rb-project-undock')),
    'Project remains open after focus returns from its View Mode menu to the workbench chrome');
  workbench.focus('workbench.parts.editor');
  await flush();
  assert.equal(workbench.root.children.some(child => child.className.includes('rb-project-undock')), false);
  assert.equal(workbench.projectTree.node.parentElement, workbench.nativeProjectTreeContainer);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectDetachedOpen.v1'), 'false');
  await workbench.commands.executeCommand('rocketbrain.desktop.focusProjectToolWindow');
  assert.ok(workbench.root.children.some(child => child.className.includes('rb-project-undock')));
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectDetachedOpen.v1'), 'true');
  workbench.root.listeners.get('pointerdown')({ target: workbench.part('workbench.parts.editor') });
  await flush();
  assert.equal(workbench.root.children.some(child => child.className.includes('rb-project-undock')), false,
    'clicking the editor also closes Undock when focus is already in the editor');
  await workbench.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(workbench.root.children.some(child => child.className.includes('rb-project-undock')), false);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'dock-pinned');
});

test('Float and Window use a real auxiliary host, preserve bounds, and return the tree on close', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  const choose = index => {
    options.click();
    const menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
    menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[index].click();
  };
  choose(3);
  await flush();
  assert.equal(workbench.auxiliaryWindows.length, 1);
  assert.equal(workbench.auxiliaryWindows[0].options.alwaysOnTop, true);
  assert.equal(workbench.auxiliaryWindows[0].options.frameless, true);
  assert.equal(workbench.auxiliaryWindows[0].options.nativeTitlebar, false);
  assert.deepEqual(JSON.parse(JSON.stringify(workbench.auxiliaryWindows[0].options.bounds)),
    { width: 440, height: 800 });
  assert.equal(workbench.auxiliaryWindows[0].container.children[1].className, 'rb-workbench-style');
  assert.ok(workbench.auxiliaryWindows[0].container.children[1].textContent.includes('.rb-project-detached-header'));
  assert.equal(workbench.projectTree.node.parentElement.className, 'rb-project-detached-body');
  assert.equal(workbench.visible.has(0), false);
  const detachedHide = workbench.auxiliaryWindows[0].container.children[0].children[0].children[1];
  assert.equal(detachedHide.attributes.get('aria-label'), 'Hide Project tool window');
  detachedHide.click();
  await flush();
  assert.equal(workbench.projectTree.node.parentElement, workbench.nativeProjectTreeContainer);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectDetachedOpen.v1'), 'false');
  await workbench.commands.executeCommand('rocketbrain.desktop.focusProjectToolWindow');
  assert.equal(workbench.auxiliaryWindows.length, 2);
  assert.deepEqual(JSON.parse(workbench.profileStorage.get('rocketbrain.workbench.projectDetachedBounds.v1')),
    { x: 100, y: 100, width: 440, height: 800 });
  workbench.auxiliaryWindows[1].closeByUser();
  await flush();
  workbench.button('Project').listeners.get('contextmenu')({
    clientX: 100, clientY: 30, preventDefault() {}, stopPropagation() {},
  });
  const menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[4].click();
  await flush();
  assert.equal(workbench.auxiliaryWindows.length, 3);
  assert.equal(workbench.auxiliaryWindows[2].options.alwaysOnTop, false);
  assert.equal(workbench.auxiliaryWindows[2].options.frameless, false);
  assert.equal(workbench.auxiliaryWindows[2].options.nativeTitlebar, true);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'window');
  let prevented = false, stopped = false;
  workbench.auxiliaryWindows[2].window.sendKey({
    key: 'F4', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false,
    preventDefault() { prevented = true; }, stopImmediatePropagation() { stopped = true; },
  });
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectDetachedOpen.v1'), 'false',
    'closing a native Project window clears its pressed state before a rail click can race it');
  await flush();
  assert.equal(prevented && stopped, true);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectDetachedOpen.v1'), 'false');
  await workbench.commands.executeCommand('rocketbrain.desktop.focusProjectToolWindow');
  assert.equal(workbench.auxiliaryWindows.length, 4);
  const restarted = createWorkbench('intellij', false, 1, [], {
    profileStorage: new Map(workbench.profileStorage),
  });
  await flush(); await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(restarted.auxiliaryWindows.length, 1);
  assert.equal(restarted.auxiliaryWindows[0].options.alwaysOnTop, false);
  assert.equal(restarted.auxiliaryWindows[0].options.nativeTitlebar, true);
  assert.equal(restarted.projectTree.node.parentElement.className, 'rb-project-detached-body');
});

test('a failed detached mode switch restores the previous Project host and its single tree', async () => {
  const failures = [];
  const workbench = createWorkbench('intellij', false, 1, [], {
    failAuxiliaryOpen: options => options.alwaysOnTop === false,
    onNotificationError: error => failures.push(error),
  });
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  let menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[3].click();
  await flush();
  const firstHost = workbench.auxiliaryWindows[0].container;
  const detachedOptions = firstHost.children[0].children[0].children[2];
  detachedOptions.click();
  menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[4].click();
  await flush();
  assert.equal(failures.length, 1);
  assert.equal(workbench.auxiliaryWindows.length, 2);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'float');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectDetachedOpen.v1'), 'true');
  assert.equal(workbench.projectTree.node.parentElement,
    workbench.auxiliaryWindows[1].container.children[0].children[1]);
  assert.equal(workbench.nativeProjectTreeContainer.children.length, 0);
});

test('a second auxiliary window failure falls back to a consistent Dock Pinned Project', async () => {
  let attempts = 0;
  const failures = [];
  const workbench = createWorkbench('intellij', false, 1, [], {
    failAuxiliaryOpen: () => ++attempts >= 2,
    onNotificationError: error => failures.push(error),
  });
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  let menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[3].click();
  await flush();
  const detachedOptions = workbench.auxiliaryWindows[0].container.children[0].children[0].children[2];
  detachedOptions.click();
  menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[4].click();
  await flush();
  assert.equal(attempts, 3);
  assert.equal(failures.length, 1);
  assert.equal(workbench.projectTree.node.parentElement, workbench.nativeProjectTreeContainer);
  assert.equal(workbench.projectTree.visible, true);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'dock-pinned');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectDetachedOpen.v1'), 'false');
  assert.equal(JSON.parse(workbench.profileStorage.get('rocketbrain.workbench.layoutState.java')).projectViewMode,
    'dock-pinned');
});

test('detaching a collapsed Project opens its tree and restores a replaced native host', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], {
    projectTreeInitiallyUnrendered: true,
  });
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  const menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[3].click();
  await flush();
  assert.equal(workbench.viewExpanded.get('rocketbrain.project'), true);
  assert.ok(workbench.events.some(event => event[0] === 'open-view' && event[1] === 'rocketbrain.project'));
  const replacement = workbench.nativeProjectTreeContainer.ownerDocument.createElement('div');
  workbench.projectTree.show(replacement);
  assert.equal(workbench.projectTree.node.parentElement.className, 'rb-project-detached-body');
  workbench.auxiliaryWindows[0].closeByUser();
  await flush();
  assert.equal(workbench.projectTree.node.parentElement, replacement);
  assert.equal(workbench.projectTree.visible, false);
  await Promise.all([
    workbench.commands.executeCommand('rocketbrain.desktop.focusProjectToolWindow'),
    workbench.commands.executeCommand('rocketbrain.desktop.focusProjectToolWindow'),
  ]);
  assert.equal(workbench.auxiliaryWindows.length, 2, 'concurrent focus requests share one auxiliary window');
});

test('Undock follows the Project tool window when Move to changes its edge', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  const options = workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options'));
  options.click();
  let menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[2].click();
  await flush();
  const overlay = workbench.root.children.find(child => child.className.includes('rb-project-undock'));
  overlay.children[0].children[2].click();
  menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const moveRow = menu.children.find(row => row.children[0]?.textContent === 'Move to');
  moveRow.children[0].click();
  moveRow.children[1].children[1].click();
  await flush();
  assert.equal(workbench.kinds.get('workbench.view.extension.rocketbrain'), 2);
  assert.equal(overlay.classList.contains('rb-project-detached-right'), true);
  assert.equal(workbench.projectTree.node.parentElement, overlay.children[1]);
});

test('Java Project stays active when the native Explorer resumes and an older snapshot restores', async () => {
  const first = createWorkbench('intellij');
  await flush();
  first.activateNativeExplorer();
  await flush();
  assert.equal(first.visible.get(0), 'workbench.view.extension.rocketbrain');

  await first.commands.executeCommand('workbench.action.moveSideBarRight');
  first.visible.set(0, 'workbench.view.explorer');
  await first.commands.executeCommand('rocketbrain.desktop.captureCurrentLayout');
  const saved = JSON.parse(first.profileStorage.get('rocketbrain.workbench.layoutState.java'));
  assert.equal(saved.visible.sidebar, 'workbench.view.extension.rocketbrain');
  saved.visible.sidebar = 'workbench.view.explorer';
  first.profileStorage.set('rocketbrain.workbench.layoutState.java', JSON.stringify(saved));

  const restored = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.explorer']], { profileStorage: first.profileStorage });
  await flush();
  assert.equal(restored.visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.equal(restored.sidebarPosition, 1);

  restored.kinds.set('workbench.view.extension.rocketbrain', 2);
  restored.activateNativeExplorer();
  await flush();
  assert.equal(restored.visible.get(0), 'workbench.view.explorer',
    'Explorer remains available if Project was deliberately moved to the other side');
});

test('dragging a tool button exposes edge targets and moves the selected tool only', async () => {
  const workbench = createWorkbench('intellij');
  const { button, documentListeners, kinds, moveCalls, profileStorage, root } = workbench;
  await flush();
  const project = button('Project');
  assert.equal(project.draggable, true);
  const initialMoves = moveCalls.length;
  const data = [];
  project.listeners.get('dragstart')({ dataTransfer: { setData: (...args) => data.push(args) } });
  const overlay = () => root.children.find(child => child.className === 'rb-tool-drop-overlay');
  assert.deepEqual(data, [['application/x-rocketbrain-tool-window', 'workbench.view.extension.rocketbrain']]);
  assert.deepEqual(overlay().children.map(child => child.textContent), ['Left', 'Right', 'Top', 'Bottom']);
  documentListeners.get('keydown')({ key: 'Escape' });
  assert.equal(overlay(), undefined);
  assert.equal(moveCalls.length, initialMoves);

  project.listeners.get('dragstart')({ dataTransfer: { setData() {} } });
  const right = overlay().children.find(child => child.className.includes('rb-tool-drop-right'));
  let accepted = false;
  right.listeners.get('dragover')({ preventDefault() { accepted = true; }, stopPropagation() {}, dataTransfer: {} });
  assert.equal(accepted, true);
  right.listeners.get('drop')({ preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.equal(overlay(), undefined);
  assert.deepEqual(moveCalls.at(-1), ['container', 'workbench.view.extension.rocketbrain', 2]);
  assert.equal(kinds.get('rocketbrain.bookmarks.view'), 0);
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.layoutState.java'))
    .locations['workbench.view.extension.rocketbrain'], 2);
});

test('Project Remove from Sidebar closes the tool without moving its peers', async () => {
  const { button, events, kinds, profileStorage, root, visible } = createWorkbench('intellij');
  await flush();
  button('Project').listeners.get('contextmenu')({ clientX: 24, clientY: 80,
    preventDefault() {}, stopPropagation() {} });
  const menu = root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu.children.find(child => child.textContent === 'Remove from Sidebar').listeners.get('click')();
  await flush();
  assert.deepEqual(events.at(-1), ['close-container', 'workbench.view.extension.rocketbrain']);
  assert.equal(visible.has(0), false);
  assert.equal(button('Project').hidden, true);
  assert.equal(kinds.get('rocketbrain.bookmarks.view'), 0);
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
});

test('Hide Active Tool Window closes the focused tool without hiding the shared docking area', async () => {
  const workbench = createWorkbench('intellij');
  await flush();
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.project');
  await workbench.commands.executeCommand('rocketbrain.desktop.hideActiveToolWindow');
  assert.ok(workbench.events.some(event => event[0] === 'close-container' &&
    event[1] === 'workbench.view.extension.rocketbrain'));
  assert.equal(workbench.events.some(event => event[0] === 'hidden' && event[1] === true &&
    event[2] === 'workbench.parts.sidebar'), false);
  assert.equal(workbench.kinds.get('rocketbrain.bookmarks.view'), 0);
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
});

test('View and Window menus use the active mode, preserve hidden bars, and restore the default layout', async () => {
  const { button, commands, events, menus, profileStorage, visible } = createWorkbench('intellij');
  const toolMenu = () => menus.filter(({ id }) => id?.id === 'RocketbrainToolWindowsMenu')
    .map(({ item }) => item);
  await flush();
  assert.ok(toolMenu().some(item => item.command.title === 'Project'));
  assert.ok(toolMenu().some(item => item.command.title === 'Database Explorer'));
  assert.ok(menus.some(({ item }) => item.command?.id === 'rocketbrain.desktop.toggleToolWindowBars'));
  assert.ok(menus.some(({ item }) => item.command?.id === 'rocketbrain.desktop.resetToolWindowLayout'));

  await commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  assert.equal(profileStorage.get('rocketbrain.workbench.toolWindowBarsHidden'), 'true');
  assert.deepEqual(events.at(-1), ['hidden', true, 'workbench.parts.activitybar']);
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.ok(toolMenu().some(item => item.command.title === 'Database Explorer'));
  assert.equal(toolMenu().some(item => item.command.title === 'Project'), false);
  assert.equal(events.filter(event => event[0] === 'hidden' && event[1] === false &&
    event[2] === 'workbench.parts.activitybar').length, 1);

  const explorer = toolMenu().find(item => item.command.title === 'Database Explorer');
  await commands.executeCommand(explorer.command.id);
  assert.equal(visible.has(0), false);
  await commands.executeCommand(explorer.command.id);
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain-database');
  await commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'default');
  assert.ok(events.some(event => event[0] === 'hidden' && event[1] === false &&
    event[2] === 'workbench.parts.activitybar'));
});

test('View tool window choices switch with the mode before layout restoration finishes', () => {
  const { menus, root, updateContext } = createWorkbench('intellij');
  const toolChoices = () => menus.filter(({ id }) => id?.id === 'RocketbrainToolWindowsMenu')
    .map(({ item }) => item.command.title);
  assert.ok(toolChoices().includes('Project'));
  assert.ok(toolChoices().includes('Maven'));
  assert.ok(toolChoices().includes('Gradle'));
  updateContext('rocketbrain.workspaceMode', 'datagrip');
  assert.equal(root.dataset.rocketbrainMode, 'database');
  assert.ok(toolChoices().includes('Database Explorer'));
  assert.equal(toolChoices().includes('Project'), false);
  assert.equal(toolChoices().includes('Maven'), false);
  assert.equal(toolChoices().includes('Gradle'), false);
  updateContext('rocketbrain.workspaceMode', 'intellij');
  assert.equal(root.dataset.rocketbrainMode, 'java');
  assert.ok(toolChoices().includes('Project'));
  assert.ok(toolChoices().includes('Database Explorer'));
});

test('View keeps its mode-specific tool window submenu without duplicate native tool lists', () => {
  const { menuRegistry, menus } = createWorkbench('intellij');
  const viewCommands = menuRegistry.getMenuItems('view').filter(item => item.command)
    .map(item => item.command.id);
  assert.equal(viewCommands.includes('workbench.view.explorer'), false);
  assert.equal(viewCommands.includes('workbench.view.extension.rocketbrain'), false);
  assert.equal(viewCommands.includes('workbench.panel.output'), false);
  assert.equal(viewCommands.includes('workbench.action.openView'), false);
  assert.ok(menus.some(row => row.id === 'file' && row.item.command?.id === 'rocketbrain.java.openProject'));
  assert.equal(menuRegistry.getMenuItems('file').some(item => item.command?.id === 'workbench.action.files.openFolder'), false);
  const database = createWorkbench('datagrip');
  assert.ok(database.menus.some(row => row.id === 'file' && row.item.command?.id === 'rocketbrain.db.project.open'));
});

test('Edit exposes Find and Bookmarks routes backed by existing commands', () => {
  const { menus } = createWorkbench('intellij');
  assert.ok(menus.some(row => row.id === 'edit' && row.item.submenu?.id === 'RocketbrainFindMenu'));
  assert.ok(menus.some(row => row.id === 'edit' && row.item.submenu?.id === 'RocketbrainBookmarksMenu'));
  const bookmarks = menus.filter(row => row.id?.id === 'RocketbrainBookmarksMenu')
    .map(row => row.item.command?.id);
  assert.deepEqual(bookmarks, ['rocketbrain.bookmarks.toggle', 'rocketbrain.bookmarks.assign',
    'rocketbrain.bookmarks.show']);
});

test('File > New and Git or VCS route Clone through the same central dialog', async () => {
  const { menus, root, commands, updateContext, events, menuRegistry } = createWorkbench('intellij');
  const menuRows = id => menus.filter(row => (row.id?.id ?? row.id) === id);
  const topLevel = id => menuRows('main').find(row => row.item.submenu?.id === id);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const openFromMenu = async (id, title) => {
    const row = menuRows(id).find(row => row.item.command?.title === title);
    assert.equal(row?.item.command?.id, 'rocketbrain.desktop.cloneRepositoryDialog');
    await commands.executeCommand(row.item.command.id);
    await flush();
    const dialog = descendants(root).find(element => element.className === 'rb-clone-dialog');
    assert.ok(dialog, `${title} opens the central Clone dialog`);
    descendants(dialog).find(element => element.attributes.get('aria-label') === 'Close').click();
  };

  assert.ok(menuRows('file').some(row => row.item.submenu?.id === 'RocketbrainFileNewMenu'));
  assert.equal(menuRows('file').some(row => row.item.command?.id === 'rocketbrain.desktop.cloneRepositoryDialog'), false,
    'Project from Version Control belongs under File > New');
  assert.equal(menuRows('RocketbrainFileNewMenu').some(row =>
    row.item.command?.id === 'workbench.action.files.newUntitledFile'), true);
  const filteredFileMenu = menuRegistry.getMenuItems('file');
  assert.equal(filteredFileMenu.some(item => item.command?.id === 'workbench.action.files.newUntitledFile'), false,
    'The native New Text File entry moves under File > New');
  await openFromMenu('RocketbrainFileNewMenu', 'Project from Version Control…');

  assert.ok(topLevel('RocketbrainVcsMenu'));
  assert.equal(topLevel('RocketbrainGitMenu'), undefined);
  await openFromMenu('RocketbrainVcsMenu', 'Get from Version Control…');

  updateContext('gitOpenRepositoryCount', '1');
  assert.equal(topLevel('RocketbrainVcsMenu'), undefined);
  assert.ok(topLevel('RocketbrainGitMenu'));
  await openFromMenu('RocketbrainGitMenu', 'Clone…');

  updateContext('gitOpenRepositoryCount', '0');
  assert.ok(topLevel('RocketbrainVcsMenu'));
  assert.equal(topLevel('RocketbrainGitMenu'), undefined);
  assert.equal(events.filter(event => event[0] === 'command' &&
    event[1] === 'rocketbrain.desktop.cloneRepositoryDialog').length, 3);
});

test('Java Home and File New Clone reuse the project parent across cancel, collision, and retry', async () => {
  const requestedModes = [], cloneDestinations = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneDefaultParent': input => { requestedModes.push(input.productMode); return 'C:\\ConfiguredProjects'; },
    'rocketbrain.cloneRepository': input => {
      cloneDestinations.push(input.destination); return { status: 'failed', code: 'destination-exists' };
    }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const homeClone = descendants(workbench.homeSidebar)
    .find(element => element.attributes.get('aria-label') === 'Clone Repository');
  homeClone.click(); await flush(); await flush();
  field('URL').value = 'https://example.invalid/team/ledger.git'; field('URL').listeners.get('input')();
  assert.equal(field('Clone into').value, 'C:\\ConfiguredProjects\\ledger');
  action('Clone').click(); await flush(); await flush();
  assert.deepEqual(cloneDestinations, ['C:\\ConfiguredProjects\\ledger']);
  assert.equal(field('Clone into').value, cloneDestinations[0]);
  assert.match(descendants(dialog()).find(element => element.className === 'rb-clone-status').textContent,
    /destination already exists/i);
  field('Clone into').value = 'D:\\Manual\\ledger'; field('Clone into').listeners.get('input')();
  action('Clone').click(); await flush(); await flush();
  assert.deepEqual(cloneDestinations, ['C:\\ConfiguredProjects\\ledger', 'D:\\Manual\\ledger']);
  assert.equal(field('Clone into').value, 'D:\\Manual\\ledger');
  action('Cancel').click();
  assert.equal(dialog(), undefined);
  const fileNew = workbench.menus.find(row => row.id?.id === 'RocketbrainFileNewMenu' &&
    row.item.command?.title === 'Project from Version Control…');
  assert.equal(fileNew?.item.command?.id, 'rocketbrain.desktop.cloneRepositoryDialog');
  await workbench.commands.executeCommand(fileNew.item.command.id); await flush(); await flush();
  field('URL').value = 'https://example.invalid/team/ledger.git'; field('URL').listeners.get('input')();
  assert.equal(field('Clone into').value, 'C:\\ConfiguredProjects\\ledger');
  assert.deepEqual(requestedModes, ['intellij', 'intellij']);
  action('Cancel').click();
});

test('a late Clone default cannot replace a typed or browsed destination, and DataGrip requests its own mode', async () => {
  const pending = [], requests = [], pickerRequests = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneDefaultParent': input => {
      requests.push(input.productMode); return new Promise(resolve => { pending.push(resolve); });
    },
    'rocketbrain.pickCloneDestination': input => { pickerRequests.push(input); return 'D:\\PickedProjects'; }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  field('URL').value = 'https://example.invalid/team/ledger.git'; field('URL').listeners.get('input')();
  field('Clone into').value = 'D:\\Typed\\ledger'; field('Clone into').listeners.get('input')();
  pending[0]('C:\\ConfiguredProjects'); await flush();
  assert.equal(field('Clone into').value, 'D:\\Typed\\ledger');
  action('Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  field('URL').value = 'https://example.invalid/team/ledger.git'; field('URL').listeners.get('input')();
  field('Choose parent folder').click(); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(pickerRequests)), [{ productMode: 'intellij', currentParent: '' }]);
  assert.equal(field('Clone into').value, 'D:\\PickedProjects\\ledger');
  pending[1]('C:\\ConfiguredProjects'); await flush();
  assert.equal(field('Clone into').value, 'D:\\PickedProjects\\ledger');
  action('Cancel').click();
  assert.deepEqual(requests, ['intellij', 'intellij']);

  let dataGripMode;
  const database = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.cloneDefaultParent': input => { dataGripMode = input.productMode; return 'C:\\LegacyProjects'; }
  } });
  await database.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog'); await flush();
  assert.equal(dataGripMode, 'datagrip');
  const dataGripDialog = descendants(database.root).find(element => element.className === 'rb-clone-dialog');
  const dataGripField = label => descendants(dataGripDialog).find(element => element.attributes.get('aria-label') === label);
  dataGripField('URL').value = 'https://example.invalid/team/ledger.git';
  dataGripField('URL').listeners.get('input')();
  assert.equal(dataGripField('Clone into').value, 'C:\\LegacyProjects\\ledger');
});

test('Clone dialog shows publish retries instead of a stale checkout status', async () => {
  let finishClone;
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneRepository': () => new Promise(resolve => { finishClone = resolve; }),
    'rocketbrain.cloneStatus': () => ({ phase: 'publish', retry: 2 })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  field('URL').value = 'https://example.invalid/team/project.git';
  field('URL').listeners.get('input')();
  field('Clone into').value = 'C:\\Projects\\project';
  field('Clone into').listeners.get('input')();
  action('Clone').click();
  await flush();
  const status = descendants(dialog).find(element => element.className === 'rb-clone-status');
  assert.equal(status.textContent, 'Finishing clone…');
  finishClone({ status: 'cancelled' });
  await flush();
});

test('File > New opens the existing-sources branch dialog and keeps Cancel local', async () => {
  const workbench = createWorkbench('intellij');
  const menu = () => workbench.menus.find(row => (row.id?.id ?? row.id) === 'RocketbrainFileNewMenu' &&
    row.item.command?.id === 'rocketbrain.java.projectFromExistingSources');
  assert.equal(menu()?.item.command?.title, 'Project from Existing Sources…');
  const moduleMenu = workbench.menus.find(row => (row.id?.id ?? row.id) === 'RocketbrainFileNewMenu' &&
    row.item.command?.id === 'rocketbrain.java.moduleFromExistingSources');
  assert.equal(moduleMenu?.item.command?.title, 'Module from Existing Sources…');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const request = { path: 'C:\\Projects\\source-app', models: [
    { file: 'pom.xml', model: 'maven', label: 'Maven' },
    { file: '.project', model: 'eclipse', label: 'Eclipse project' }
  ] };
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesChoiceDialog', request);
  await flush();
  let dialog = descendants(workbench.root).find(element => element.className === 'rb-existing-sources-dialog');
  assert.equal(dialog.attributes.get('aria-label'), 'Project from Existing Sources');
  const radios = descendants(dialog).filter(element => element.tag === 'input');
  assert.equal(radios.length, 4);
  assert.equal(radios[0].checked, true);
  assert.equal(radios[1].checked, true);
  const button = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  assert.ok(button('Create'), 'Maven and Gradle external models create the reviewed project');
  button('Cancel').click();
  assert.equal((await pending).status, 'cancelled');
  assert.equal(descendants(workbench.root).some(element => element.className === 'rb-existing-sources-dialog'), false);
  assert.equal(workbench.events.some(event => event[1] === 'vscode.openFolder'), false);

  pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesChoiceDialog', request);
  await flush();
  dialog = descendants(workbench.root).find(element => element.className === 'rb-existing-sources-dialog');
  const second = descendants(dialog).filter(element => element.tag === 'input');
  second[3].checked = true; second[0].checked = false;
  second[3].listeners.get('change')();
  descendants(dialog).find(element => element.tag === 'button' && element.textContent === 'Next').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), { status: 'selected', branch: 'sources' });

  pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesChoiceDialog', request);
  await flush();
  dialog = descendants(workbench.root).find(element => element.className === 'rb-existing-sources-dialog');
  const third = descendants(dialog).filter(element => element.tag === 'input');
  third[1].checked = false; third[2].checked = true;
  third[2].listeners.get('change')();
  descendants(dialog).find(element => element.tag === 'button' && element.textContent === 'Next').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)),
    { status: 'selected', branch: 'external', file: '.project', model: 'eclipse' });

  pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesChoiceDialog', request);
  await flush();
  dialog = descendants(workbench.root).find(element => element.className === 'rb-existing-sources-dialog');
  let prevented = false;
  dialog.listeners.get('keydown')({ key: 'Escape', preventDefault() { prevented = true; }, stopPropagation() {} });
  assert.equal(prevented, true);
  assert.equal((await pending).status, 'cancelled');
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  assert.equal(menu(), undefined);
});

test('existing-sources configuration keeps Name, Location and Format through Back and returns checked source roots', async () => {
  const workbench = createWorkbench('intellij');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const request = { path: 'C:\\Projects\\source-app', name: 'source-app', sourceRoots: [
    { relative: 'src/main/java', role: 'main source' },
    { relative: 'src/test/java', role: 'test source' }
  ] };
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', request);
  await flush();
  let dialog = descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  assert.equal(dialog.attributes.get('aria-label'), 'Project from Existing Sources');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  assert.equal(field('Name').value, 'source-app');
  assert.equal(field('Location').value, request.path);
  assert.equal(field('Format').value, 'directory');
  field('Name').value = 'Standalone';
  field('Location').value = 'C:\\Projects\\standalone';
  field('Format').value = 'file';
  action('Next').click();
  const sourcePage = descendants(dialog).find(element => element.attributes.get('aria-label') === 'Source roots');
  assert.equal(sourcePage.hidden, false);
  action('Back').click();
  assert.equal(sourcePage.hidden, true);
  assert.equal(field('Name').value, 'Standalone');
  assert.equal(field('Format').value, 'file');
  action('Next').click();
  field('src/test/java').checked = false;
  action('Next').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), {
    status: 'selected', name: 'Standalone', location: 'C:\\Projects\\standalone',
    format: 'file', sourceRoots: ['src/main/java']
  });

  pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', request);
  await flush();
  dialog = descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  const back = descendants(dialog).find(element => element.tag === 'button' && element.textContent === 'Back');
  back.click();
  assert.equal((await pending).status, 'back');
  pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', request);
  await flush();
  dialog = descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  const cancel = descendants(dialog).find(element => element.tag === 'button' && element.textContent === 'Cancel');
  cancel.click();
  assert.equal((await pending).status, 'cancelled');
  assert.equal(workbench.events.some(event => event[1] === 'vscode.openFolder'), false);
});

test('existing-sources collision asks Yes, No or Cancel before advancing the wizard', async () => {
  const workbench = createWorkbench('intellij');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const request = { path: 'C:\\Projects\\source-app', name: 'source-app', creation: true,
    sourceRoots: [{ relative: 'src/main/java', role: 'main source' }],
    libraryCandidates: [], sdkChoices: [{ name: 'JavaSE-25', path: 'C:\\JDK\\25' }],
    existingMetadata: { paths: ['.idea', 'legacy.iml', 'api/nested.iml'], fingerprint: 'a'.repeat(64) } };
  const dialog = () => descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  const popup = () => descendants(workbench.root).find(element =>
    element.attributes.get('aria-label') === 'Existing project metadata');
  const action = (root, label) => descendants(root).find(element =>
    element.tag === 'button' && element.textContent === label);
  const page = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', request);
  await flush();
  action(dialog(), 'Next').click(); await flush();
  assert.equal(popup().attributes.get('role'), 'alertdialog');
  assert.match(descendants(popup()).find(element => /legacy\.iml/.test(element.textContent))?.textContent, /recovery copy/);
  assert.match(descendants(popup()).find(element => /nested\.iml/.test(element.textContent))?.textContent, /api\/nested\.iml/);
  action(popup(), 'No').click(); await flush();
  assert.equal(popup(), undefined);
  assert.notEqual(page('Project name and location').hidden, true);
  const format = descendants(dialog()).find(element => element.attributes.get('aria-label') === 'Format');
  format.value = 'file'; action(dialog(), 'Next').click(); await flush();
  assert.equal(popup(), undefined);
  assert.ok(descendants(dialog()).some(element => /Choose directory-based format/.test(element.textContent)));
  format.value = 'directory';
  action(dialog(), 'Next').click(); await flush();
  action(popup(), 'Yes').click(); await flush();
  assert.equal(page('Source roots').hidden, false);
  for (let index = 0; index < 4; index++) action(dialog(), 'Next').click();
  action(dialog(), 'Create').click();
  const chosen = await pending;
  assert.equal(chosen.replaceExistingMetadata, true);
  assert.equal(chosen.existingMetadataFingerprint, 'a'.repeat(64));

  pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', request);
  await flush(); action(dialog(), 'Next').click(); await flush();
  action(popup(), 'Cancel').click();
  assert.equal((await pending).status, 'cancelled');
  assert.equal(popup(), undefined);
});

test('existing-sources creation reviews libraries, module, SDK and frameworks with Back preserving choices', async () => {
  const workbench = createWorkbench('intellij');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', {
    path: 'C:\\Projects\\source-app', name: 'source-app', creation: true,
    sourceRoots: [{ relative: 'src/main/java', role: 'main source' }],
    libraryCandidates: [{ relative: 'lib/api.jar', size: 12 }],
    sdkChoices: [{ name: 'JavaSE-25', path: 'C:\\JDK\\25' }]
  });
  await flush();
  const dialog = descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const page = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  field('Name').value = 'Standalone';
  action('Next').click();
  assert.equal(page('Source roots').hidden, false);
  action('Next').click();
  assert.equal(page('Libraries').hidden, false);
  field('Library lib/api.jar').checked = true;
  action('Next').click();
  assert.equal(page('Modules').hidden, false);
  field('Module name').value = 'Core';
  action('Next').click();
  assert.equal(page('SDK').hidden, false);
  action('Back').click();
  assert.equal(field('Module name').value, 'Core');
  action('Back').click();
  assert.equal(field('Library lib/api.jar').checked, true);
  action('Next').click();
  action('Next').click();
  assert.equal(field('Project SDK').value, '0');
  action('Next').click();
  assert.equal(page('Frameworks').hidden, false);
  assert.equal(action('Create')?.textContent, 'Create');
  action('Create').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), {
    status: 'selected', name: 'Standalone', location: 'C:\\Projects\\source-app',
    format: 'directory', sourceRoots: ['src/main/java'], create: true,
    libraries: ['lib/api.jar'], moduleName: 'Core', output: '.rocketbrain-out',
    sdk: { name: 'JavaSE-25', path: 'C:\\JDK\\25' }, frameworks: []
  });
});

test('existing-sources Frameworks selection is preserved through Back and committed only on Create', async () => {
  const workbench = createWorkbench('intellij');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const request = { path: 'C:\\Projects\\spring-source', name: 'spring-source', creation: true,
    sourceRoots: [{ relative: 'src/main/java', role: 'main source' }],
    libraryCandidates: [], sdkChoices: [{ name: 'JavaSE-25', path: 'C:\\JDK\\25' }],
    frameworkCandidates: [{ id: 'spring', label: 'Spring', incomplete: false,
      files: [{ relative: 'src/main/java/AppConfig.java', kind: 'spring-configuration-java',
        sha256: 'a'.repeat(64) }] }] };
  const pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', request);
  await flush();
  const dialog = descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  for (let index = 0; index < 5; index++) action('Next').click();
  assert.equal(field('Framework Spring').disabled, false);
  assert.equal(field('Framework Spring').checked, false);
  field('Framework Spring').checked = true;
  assert.ok(descendants(dialog).some(element => element.textContent === 'Java configuration'));
  field('Group configuration files by Type').checked = false;
  field('Group configuration files by Directory').checked = true;
  field('Group configuration files by Directory').listeners.get('change')();
  assert.ok(descendants(dialog).some(element => element.textContent === 'src/main/java'));
  action('Back').click();
  action('Next').click();
  assert.equal(field('Framework Spring').checked, true);
  action('Create').click();
  assert.deepEqual((await pending).frameworks, ['spring']);

  const cancelled = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', request);
  await flush();
  const nextDialog = descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  const nextField = label => descendants(nextDialog).find(element => element.attributes.get('aria-label') === label);
  const nextAction = label => descendants(nextDialog).find(element => element.tag === 'button' && element.textContent === label);
  for (let index = 0; index < 5; index++) nextAction('Next').click();
  assert.equal(nextField('Framework Spring').checked, false);
  nextField('Framework Spring').checked = true;
  nextAction('Cancel').click();
  assert.equal((await cancelled).status, 'cancelled');
});

test('existing-sources Frameworks page does not claim no support after an incomplete scan', async () => {
  const workbench = createWorkbench('intellij');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const request = { path: 'C:\\Projects\\large-source', name: 'large-source', creation: true,
    sourceRoots: [{ relative: 'src/main/java', role: 'main source' }],
    libraryCandidates: [], sdkChoices: [{ name: 'JavaSE-25', path: 'C:\\JDK\\25' }],
    frameworkCandidates: [], frameworkScanIncomplete: true };
  const pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', request);
  await flush();
  const dialog = descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  for (let index = 0; index < 5; index++) action('Next').click();
  const page = descendants(dialog).find(element => element.attributes.get('aria-label') === 'Frameworks');
  assert.equal(page.hidden, false);
  assert.ok(descendants(page).some(element => /framework scan was incomplete/i.test(element.textContent)));
  assert.equal(descendants(page).some(element =>
    /No supported framework configuration was detected/.test(element.textContent)), false);
  action('Cancel').click();
  assert.equal((await pending).status, 'cancelled');
});

test('existing-sources wizard splits physical source folders and accepts a newly picked SDK', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.existingSources.pickSdk': request => {
      assert.equal(request.reviewId, 'a'.repeat(64));
      return { name: 'JavaSE-25', path: 'C:\\JDK\\25' };
    }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const pending = workbench.commands.executeCommand('rocketbrain.desktop.existingSourcesConfigurationDialog', {
    path: 'C:\\Projects\\multi', name: 'multi', creation: true, reviewId: 'a'.repeat(64),
    sourceRoots: [
      { relative: 'api/src/main/java', role: 'main source', moduleRoot: 'api' },
      { relative: 'worker/src/main/java', role: 'main source', moduleRoot: 'worker' }
    ], libraryCandidates: [], sdkChoices: []
  });
  await flush();
  const dialog = descendants(workbench.root).find(element =>
    element.className.split(' ').includes('rb-existing-sources-config-dialog'));
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  action('Next').click(); action('Next').click(); action('Next').click();
  const split = descendants(dialog).find(element => element.tag === 'input' && element.value === 'separate');
  const merged = descendants(dialog).find(element => element.tag === 'input' && element.value === 'one');
  assert.equal(split.disabled, false);
  merged.checked = false; split.checked = true; split.listeners.get('change')();
  field('api module name').value = 'Api';
  field('api module name').listeners.get('input')();
  field('api output directory').value = 'target/classes';
  field('worker module name').value = 'Worker';
  field('worker module name').listeners.get('input')();
  assert.equal(field('worker depends on Api (api)').value, 'api');
  field('worker depends on Api (api)').checked = true;
  field('api depends on Worker (worker)').checked = true;
  action('Next').click();
  assert.equal(descendants(dialog).find(element => element.attributes.get('aria-label') === 'Modules').hidden, false);
  assert.match(descendants(dialog).find(element => element.attributes.get('role') === 'alert').textContent, /cycle/);
  field('api depends on Worker (worker)').checked = false;
  action('Back').click();
  assert.equal(descendants(dialog).find(element => element.attributes.get('aria-label') === 'Libraries').hidden, false);
  action('Next').click();
  assert.equal(field('worker depends on Api (api)').checked, true);
  action('Next').click();
  assert.equal(field('Project SDK').value, '');
  action('Add SDK…').click();
  await flush();
  assert.equal(field('Project SDK').value, '0');
  action('Next').click(); action('Create').click();
  const selected = await pending;
  assert.equal(selected.status, 'selected');
  assert.deepEqual(JSON.parse(JSON.stringify(selected.modules)), [
    { root: 'api', name: 'Api', sourceRoots: ['api/src/main/java'],
      output: 'target/classes', dependsOn: [] },
    { root: 'worker', name: 'Worker', sourceRoots: ['worker/src/main/java'],
      output: '.rocketbrain-out', dependsOn: ['api'] }
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(selected.sdk)), { name: 'JavaSE-25', path: 'C:\\JDK\\25' });
});

test('Run menu and header picker open one central configuration dialog with draft Apply and Cancel', async () => {
  const calls = [];
  const snapshot = {
    sessionId: 'run-session', selectedId: 'cfg-1', restricted: false, busy: false,
    configurations: [{ id: 'cfg-1', name: 'Main', type: 'application', dirty: false, created: false, invalid: false }],
    selected: { id: 'cfg-1', type: 'application', name: 'Main', projectUri: 'file:///project',
      mainClass: 'com.example.Main', projectName: 'project', javaHome: 'C:\\jdk', args: [], vmArgs: [],
      created: false, springProfiles: [], springProfileSource: 'environment',
      environmentKeys: ['TOKEN'], beforeLaunch: null, beforeLaunchTaskId: null, beforeLaunchChoices: [] },
    templates: [{ id: 'application', label: 'Application', create: true },
      { id: 'spring-boot', label: 'Spring Boot', create: true },
      { id: 'junit', label: 'JUnit', create: false, reason: 'Use the Java Tests tool window.' }],
    projects: [{ uri: 'file:///project', name: 'project', tool: 'maven', jdk: 'C:\\jdk', buildOnly: false }],
    problem: null, lastApply: null, actions: { add: true, apply: false, ok: true, run: true, cancel: true }
  };
  const externalCommands = {
    'rocketbrain.java.workbench.listRunConfigurations': () => [{ id: 'cfg-1', name: 'Main' }],
    'rocketbrain.java.workbench.getSelectedRunConfiguration': () => ({ id: 'cfg-1', name: 'Main' }),
    'rocketbrain.java.runConfigDialog.open': options => { calls.push(['open', options]); return structuredClone(snapshot); },
    'rocketbrain.java.runConfigDialog.action': request => {
      calls.push([request.action, request]);
      if (request.action === 'cancel' || request.action === 'ok') return { closed: true };
      if (request.action === 'edit') {
        Object.assign(snapshot.selected, request.values);
        snapshot.configurations[0].name = snapshot.selected.name;
        snapshot.configurations[0].dirty = true;
      }
      if (request.action === 'add' && request.template === 'spring-boot') {
        snapshot.selectedId = 'draft-spring';
        snapshot.selected = { ...snapshot.selected, id: 'draft-spring', type: 'spring-boot', created: true,
          springProfiles: [], springProfileSource: 'environment' };
        snapshot.configurations.push({ id: 'draft-spring', name: snapshot.selected.name, type: 'spring-boot',
          dirty: true, created: true, invalid: false });
      }
      if (request.action === 'setSpringProfiles') {
        snapshot.selected.springProfiles = request.profiles;
        snapshot.selected.springProfileSource = request.profileSource;
      }
      if (request.action === 'apply') snapshot.lastApply = { attempted: 1, applied: 1, partial: false };
      return structuredClone(snapshot);
    }
  };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands, pick: 'Edit Configurations…' });
  await flush();
  const menu = workbench.menus.find(row => row.id === 'run' && row.item.command?.title === 'Edit Configurations…');
  assert.equal(menu?.item.command?.id, 'rocketbrain.desktop.runConfigurationsDialog');
  await workbench.commands.executeCommand(menu.item.command.id);
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className.includes('rb-run-config-dialog'));
  assert.ok(dialog);
  const find = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  assert.ok(find('Main class'));
  assert.ok(find('Before launch task'));
  assert.ok(action('Replace values…'));
  let preventedAdd = false;
  dialog.listeners.get('keydown')({ key: 'Insert', altKey: true,
    preventDefault() { preventedAdd = true; }, stopPropagation() {} });
  await flush();
  assert.equal(preventedAdd, true);
  assert.ok(action('Spring Boot'));
  assert.equal(action('JUnit').disabled, true);
  action('Application').click();
  await flush();
  assert.equal(calls.some(row => row[0] === 'add' && row[1].template === 'application'), true);
  find('Name').value = 'Renamed';
  action('Apply').click();
  await flush(); await flush();
  assert.equal(calls.find(row => row[0] === 'edit')[1].values.name, 'Renamed');
  assert.equal(calls.some(row => row[0] === 'apply'), true);
  find('Name').value = 'Discard this';
  action('Cancel').click();
  await flush();
  assert.equal(calls.filter(row => row[0] === 'edit').length, 1, 'Cancel does not flush unsaved form values');
  assert.equal(descendants(workbench.root).some(element => element.className.includes('rb-run-config-dialog')), false);
  workbench.button('Main').click();
  await flush(); await flush();
  assert.equal(calls.filter(row => row[0] === 'open').length, 2, 'the header Edit Configurations route uses the same dialog');
  const reopened = descendants(workbench.root).find(element => element.className.includes('rb-run-config-dialog'));
  const reopenedAction = label => descendants(reopened).find(element => element.tag === 'button' && element.textContent === label);
  const reopenedField = label => descendants(reopened).find(element => element.attributes.get('aria-label') === label);
  reopenedAction('+').click(); await flush();
  reopenedAction('Spring Boot').click(); await flush();
  assert.ok(reopenedField('Active profiles (comma separated)'));
  reopenedField('Active profiles (comma separated)').value = 'dev, local';
  reopenedAction('Apply').click(); await flush(); await flush();
  assert.deepEqual(Array.from(calls.find(row => row[0] === 'setSpringProfiles')[1].profiles), ['dev', 'local']);
});

test('JUnit template fields in the central run dialog flush before launching the selected test configuration',async()=>{
  const calls=[];
  const snapshot={sessionId:'test-config-session',selectedId:'junit-1',restricted:false,busy:false,
    configurations:[{id:'junit-1',name:'Target test',type:'junit',dirty:false,created:false,invalid:false}],
    selected:{id:'junit-1',type:'junit',name:'Target test',projectUri:'file:///project',
      testKind:'method',className:'demo.Cases',methodName:'selected',packageName:'',
      taskName:'',buildTaskChoices:[],created:false},
    templates:[{id:'junit',label:'JUnit',create:true},{id:'testng',label:'TestNG',create:true},
      {id:'maven',label:'Maven',create:true},{id:'gradle',label:'Gradle',create:true}],
    projects:[{uri:'file:///project',name:'project',tool:'maven',jdk:'C:\\jdk',buildOnly:false}],
    problem:null,lastApply:null,actions:{add:true,apply:false,ok:true,run:true,debug:true,cancel:true}};
  const externalCommands={
    'rocketbrain.java.runConfigDialog.open':()=>structuredClone(snapshot),
    'rocketbrain.java.runConfigDialog.action':request=>{
      calls.push(request);
      if(request.action==='run')return {closed:true};
      if(request.action==='edit')Object.assign(snapshot.selected,request.values);
      return structuredClone(snapshot);
    }};
  const workbench=createWorkbench('intellij',false,1,[],{externalCommands});
  await workbench.commands.executeCommand('rocketbrain.desktop.runConfigurationsDialog');
  await flush();
  const descendants=element=>element.children.flatMap(child=>[child,...descendants(child)]);
  const dialog=descendants(workbench.root).find(element=>element.className.includes('rb-run-config-dialog'));
  assert.ok(dialog);
  const find=label=>descendants(dialog).find(element=>element.attributes.get('aria-label')===label);
  const button=label=>descendants(dialog).find(element=>element.tag==='button'&&element.textContent===label);
  assert.equal(find('Test kind').value,'method');
  assert.equal(find('Class').value,'demo.Cases');
  assert.equal(find('Method').value,'selected');
  find('Method').value='changed';
  button('Run').click();
  await flush();await flush();
  assert.equal(calls[0].action,'edit');
  assert.equal(calls[0].values.methodName,'changed');
  assert.equal(calls[1].action,'run');
  assert.equal(calls[1].debug,false);
});

test('File Project Structure and Windows chord open one staged Java module editor', async () => {
  const calls = [];
  const project = { id: 'module-1', uri: 'file:///project', root: 'C:\\project', name: 'project',
    tool: 'java', buildOnly: false, jdk: 'C:\\jdk', languageLevel: '17', outputRoots: ['C:\\project\\bin'],
    sourceRoots: [{ path: 'C:\\project\\src', name: 'src', scope: 'main', generated: false, unavailable: false }],
    libraries: [], editableSources: true, revision: 'review-1' };
  const model = () => ({ projects: [structuredClone(project)], restricted: false, problem: null });
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.projectStructure.open': () => { calls.push('open'); return model(); },
    'rocketbrain.java.projectStructure.pickSourceRoot': request => {
      calls.push(['pick', request]); return { directory: 'C:\\project\\more' };
    },
    'rocketbrain.java.projectStructure.apply': request => {
      calls.push(['apply', request]);
      project.sourceRoots.push({ path: request.directory, name: 'more', scope: 'main', generated: false, unavailable: false });
      project.revision = 'review-2';
      return { status: 'applied', model: model() };
    }
  } });
  const menu = workbench.menus.find(row => row.id === 'file' &&
    row.item.command?.id === 'rocketbrain.desktop.projectStructureDialog');
  assert.equal(menu?.item.command?.title, 'Project Structure…');
  const key = require('../package.json').contributes.keybindings.find(binding =>
    binding.command === 'rocketbrain.desktop.projectStructureDialog');
  assert.equal(key.key, 'ctrl+alt+shift+s');
  assert.match(key.when, /workspaceMode == intellij/);
  await workbench.commands.executeCommand(menu.item.command.id);
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  let dialog = descendants(workbench.root).find(element => element.className.includes('rb-project-structure-dialog'));
  assert.ok(dialog);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  assert.ok(action('Project'));
  assert.ok(action('Modules'));
  assert.ok(action('Libraries'));
  assert.ok(action('Facets'));
  assert.ok(action('Artifacts'));
  action('Modules').click();
  assert.ok(action('Sources'));
  assert.ok(action('Add Sources Root…'));
  action('Add Sources Root…').click();
  await flush(); await flush();
  assert.equal(calls.filter(call => Array.isArray(call) && call[0] === 'apply').length, 0);
  assert.ok(action('Discard Change'));
  action('Cancel').click();
  assert.equal(calls.filter(call => Array.isArray(call) && call[0] === 'apply').length, 0,
    'Cancel does not apply a staged source root');
  await workbench.commands.executeCommand(menu.item.command.id);
  await flush();
  dialog = descendants(workbench.root).find(element => element.className.includes('rb-project-structure-dialog'));
  action('Modules').click(); action('Add Sources Root…').click();
  await flush(); await flush();
  action('Apply').click(); await flush(); await flush();
  assert.equal(calls.filter(call => Array.isArray(call) && call[0] === 'apply').length, 1);
  assert.ok(action('more'));
  action('OK').click();
});

test('Project Structure Dependencies shows imported classpath entries and selected entry details', async () => {
  const first = { id: 'one', uri: 'file:///one', root: 'C:\\one', name: 'one', tool: 'maven',
    buildOnly: false, jdk: 'C:\\jdk', languageLevel: '21', outputRoots: [], sourceRoots: [],
    libraries: [{ name: 'spring-core.jar', path: 'C:\\m2\\spring-core.jar', kind: 'classpath' },
      { name: 'module.jar', path: 'C:\\m2\\module.jar', kind: 'modulepath' }],
    editableSources: false, revision: 'one' };
  const second = { ...first, id: 'two', uri: 'file:///two', root: 'C:\\two', name: 'two',
    libraries: [{ name: 'only.jar', path: 'C:\\m2\\only.jar', kind: 'classpath' }], revision: 'two' };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.projectStructure.open': () => ({ projects: [first, second], restricted: false, problem: null })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.projectStructureDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className.includes('rb-project-structure-dialog'));
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const field = label => descendants(dialog).find(element => element.className === 'rb-project-structure-field' &&
    element.children[0].textContent === label)?.children[1].textContent;
  action('Modules').click();
  action('Dependencies').click();
  assert.ok(descendants(dialog).some(element => element.attributes.get('aria-label') === 'Observed module dependencies'));
  assert.ok(action('1. spring-core.jar · Class path'));
  assert.ok(action('2. module.jar · Module path'));
  assert.equal(field('Java engine path'), undefined);
  action('2. module.jar · Module path').click();
  assert.equal(field('Selected entry'), 'module.jar');
  assert.equal(field('Java engine path'), 'C:\\m2\\module.jar');
  assert.equal(field('Entry type'), 'Module path');
  action('two').click();
  assert.ok(action('1. only.jar · Class path'));
  assert.equal(field('Selected entry'), undefined, 'selection does not leak into a different module');
  action('Cancel').click();
});

test('Artifacts + JAR wizard stages a module JAR; Cancel leaves it unsaved and Apply makes Build available', async () => {
  const calls = [];
  const project = { id: 'one', uri: 'file:///project', root: 'C:\\project', name: 'project', tool: 'java',
    buildOnly: false, jdk: 'C:\\jdk', languageLevel: '21', outputRoots: ['C:\\project\\bin'],
    sourceRoots: [], libraries: [{ name: 'api.jar', path: 'C:\\libs\\api.jar', kind: 'classpath' }],
    editableSources: true, revision: 'model-1', artifactRevision: 'artifacts-1', artifacts: [] };
  const model = () => ({ projects: [structuredClone(project)], restricted: false, problem: null });
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.projectStructure.open': model,
    'rocketbrain.java.projectStructure.mainClasses': () => ['demo.Main'],
    'rocketbrain.java.projectStructure.saveArtifact': request => {
      calls.push(request);
      const artifact = { ...request.artifact, id: '11111111-1111-1111-1111-111111111111' };
      project.artifacts.push(artifact); project.artifactRevision = 'artifacts-2';
      return { status: 'applied', artifact, model: model() };
    },
    'rocketbrain.java.projectStructure.buildArtifact': request => {
      calls.push(['build', request]); return { file: 'C:\\project\\out\\artifacts\\project\\project.jar' };
    }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const findDialog = () => descendants(workbench.root).find(element => element.className.includes('rb-project-structure-dialog'));
  const button = (parent, label) => descendants(parent).find(element => element.tag === 'button' && element.textContent === label);
  const field = (parent, label) => descendants(parent).find(element => element.attributes.get('aria-label') === label);
  const openWizard = async () => {
    await workbench.commands.executeCommand('rocketbrain.desktop.projectStructureDialog'); await flush();
    const dialog = findDialog(); button(dialog, 'Artifacts').click();
    button(dialog, '+').click(); button(dialog, 'JAR ▸').click();
    button(dialog, 'From modules with dependencies…').click();
    const wizard = descendants(dialog).find(element => element.attributes.get('aria-label') === 'Create JAR from Modules');
    assert.ok(wizard);
    assert.equal(field(wizard, 'Module').value, project.uri);
    assert.equal(field(wizard, 'JAR files from libraries').value, 'copy');
    assert.ok(field(wizard, 'Directory for META-INF/MANIFEST.MF'));
    assert.ok(descendants(wizard).some(element => element.tag === 'input' && element.type === 'checkbox'));
    return { dialog, wizard };
  };
  let { dialog, wizard } = await openWizard();
  button(wizard, 'Cancel').click(); button(dialog, 'Cancel').click();
  assert.equal(calls.length, 0, 'cancelling either dialog never calls the artifact save command');
  ({ dialog, wizard } = await openWizard());
  button(wizard, 'Browse…').click(); await flush(); await flush();
  button(wizard, 'demo.Main').click();
  assert.equal(field(wizard, 'Main class').children[0].value, 'demo.Main');
  button(wizard, 'OK').click();
  assert.equal(calls.length, 0, 'wizard OK is only a staged draft');
  assert.equal(button(dialog, 'Apply').disabled, false);
  button(dialog, 'Apply').click(); await flush(); await flush();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].artifact.mainClass, 'demo.Main');
  assert.ok(button(dialog, 'Build Artifact'));
  button(dialog, 'Build Artifact').click(); await flush(); await flush();
  assert.equal(calls[1][0], 'build');
  button(dialog, 'Cancel').click();
  assert.ok(workbench.menus.some(row => row.item.command?.id === 'rocketbrain.desktop.buildArtifactsDialog'));
});

test('Alt+Shift+F10 picker runs a chosen configuration and 0 opens Edit Configurations', async () => {
  const run = [], selected = [];
  const snapshot = { sessionId: 'shortcut-session', selectedId: null, restricted: false, busy: false,
    configurations: [], selected: null, projects: [], problem: null, lastApply: null,
    actions: { add: true, apply: false, ok: true, run: false, cancel: true } };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.workbench.listRunConfigurations': () => [{ id: 'saved-1', name: 'Server' }],
    'rocketbrain.java.workbench.selectRunConfiguration': id => { selected.push(id); },
    'rocketbrain.java.workbench.run': request => { run.push(request); },
    'rocketbrain.java.runConfigDialog.open': () => structuredClone(snapshot),
    'rocketbrain.java.runConfigDialog.action': request => request.action === 'cancel' ? { closed: true } : structuredClone(snapshot),
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.pickRunConfiguration');
  assert.equal(workbench.picker.title, 'Run Configuration');
  assert.equal(workbench.picker.items[0].label, 'Server');
  workbench.picker.selectedItems = [workbench.picker.items[0]];
  workbench.picker.accept();
  await flush(); await flush();
  assert.deepEqual(selected, ['saved-1']);
  assert.deepEqual(JSON.parse(JSON.stringify(run)), [{ id: 'saved-1' }]);
  await workbench.commands.executeCommand('rocketbrain.desktop.pickRunConfiguration');
  workbench.picker.changeValue('0');
  await flush(); await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  assert.ok(descendants(workbench.root).some(element => element.className.includes('rb-run-config-dialog')));
  assert.equal(run.length, 1, '0 opens editing without launching a second run');
});

test('run widget routes a saved JUnit choice through the test configuration runner',async()=>{
  const selected=[],runs=[];
  const workbench=createWorkbench('intellij',false,1,[],{externalCommands:{
    'rocketbrain.java.runConfigDialog.list':()=>[{id:'junit-1',name:'One test',type:'junit'}],
    'rocketbrain.java.runConfigDialog.select':id=>{selected.push(id);return {id,name:'One test',type:'junit'};},
    'rocketbrain.java.runConfigDialog.selected':()=>selected.length?{id:'junit-1',name:'One test',type:'junit'}:null,
    'rocketbrain.java.runConfigDialog.run':request=>{runs.push(request);return {state:'completed'};},
    'rocketbrain.java.workbench.run':()=>assert.fail('JUnit must not launch Application'),
  }});
  await workbench.commands.executeCommand('rocketbrain.desktop.pickRunConfiguration');
  assert.equal(workbench.picker.items[0].label,'One test');
  workbench.picker.selectedItems=[workbench.picker.items[0]];
  workbench.picker.accept();
  await flush();await flush();
  assert.deepEqual(selected,['junit-1']);
  assert.deepEqual(JSON.parse(JSON.stringify(runs)),[{id:'junit-1',debug:false}]);
});

test('Enterprise account login stays separate from URL cloning and preserves the typed URL and destination', async () => {
  const requests = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneRepository': request => { requests.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ status: 'progress', phase: 'connecting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const tab = label => descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === label));
  field('URL').value = 'https://git.example.invalid/group/repo.git'; field('URL').listeners.get('input')();
  field('Clone into').value = 'C:\\Projects\\repo'; field('Clone into').listeners.get('input')();
  tab('GitHub Enterprise').click();
  field('Server').value = 'https://git.example.invalid'; field('Server').listeners.get('input')();
  field('Token').value = 'fixture-token'; field('Token').listeners.get('input')();
  assert.equal(field('Enterprise repository URL'), undefined,
    'The Enterprise account form must not offer a direct clone that ignores the typed token');
  assert.equal(action('Clone').disabled, true, 'An Enterprise account must be connected before cloning its repository');
  assert.equal(field('Authentication method'), undefined);
  assert.equal(action('Use GitHub CLI'), undefined);
  assert.equal(action('Use Repository URL…'), undefined);
  assert.equal(descendants(dialog).some(element => element.textContent === 'Remember entered token in this app'), false);
  tab('Repository URL').click();
  assert.equal(tab('Repository URL').attributes.get('aria-selected'), 'true');
  assert.equal(field('URL').value, 'https://git.example.invalid/group/repo.git');
  assert.equal(field('Clone into').value, 'C:\\Projects\\repo');
  assert.equal(action('Clone').disabled, false);
  action('Clone').click();
  await flush(); await flush();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].provider, 'url');
  assert.equal(requests[0].credentialMode, undefined);
  assert.equal(requests[0].recurseSubmodules, true);
  assert.equal(requests[0].token, undefined);
  assert.equal(requests[0].server, undefined);
});

test('no-account Enterprise Clone follows the observed Server, Token, scope, Log In order', async () => {
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const tab = label => descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === label));
  assert.deepEqual(['Repository URL', 'GitHub', 'GitHub Enterprise', 'GitLab'].map(label => Boolean(tab(label))),
    [true, true, true, true]);
  tab('GitHub Enterprise').click();
  const content = descendants(dialog).find(element => element.className === 'rb-clone-content');
  assert.deepEqual(content.children.map(element => element.className), [
    'rb-clone-provider-heading', 'rb-clone-row', 'rb-clone-row', 'rb-clone-hint',
    'rb-clone-button', 'rb-clone-button'
  ]);
  assert.equal(content.children[0].textContent, 'Log In to GitHub Enterprise');
  assert.equal(content.children[1].children[0].textContent, 'Server:');
  assert.equal(content.children[2].children[0].textContent, 'Token:');
  const tokenRow = content.children[2].children[1];
  assert.equal(tokenRow.children[0].attributes.get('aria-label'), 'Token');
  assert.equal(tokenRow.children[0].type, 'password');
  assert.equal(tokenRow.children[1].textContent, 'Generate…');
  assert.match(content.children[3].textContent, /repo, gist, read:org, workflow, read:user, user:email/);
  assert.equal(content.children[4].textContent, 'Log In');
  assert.equal(content.children[4].classList.contains('rb-clone-login'), true);
  assert.equal(content.children[5].textContent, 'Use existing Git credentials or SSH…');
  const footer = descendants(dialog).find(element => element.className === 'rb-clone-actions');
  assert.deepEqual(footer.children.map(element => element.textContent), ['Clone', 'Cancel']);
  assert.equal(footer.children[0].disabled, true);
});

test('Enterprise Log In uses the signed-in GitHub CLI account when no token is entered', async () => {
  const logins = [], listings = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': request => {
      logins.push(request);
      return { status: 'connected', accountLabel: 'fixture-user' };
    },
    'rocketbrain.cloneListRepositories': request => {
      listings.push(request);
      return { status: 'listed', repositories: [] };
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const tab = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  tab.click();
  field('Server').value = 'https://ghe.example.invalid'; field('Server').listeners.get('input')();
  assert.equal(field('Token').value, '');
  action('Log In').click();
  await flush(); await flush(); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(logins)), [{ provider: 'githubEnterprise',
    server: 'https://ghe.example.invalid', rememberToken: false, authSource: 'cli' }]);
  assert.equal(listings.length, 1);
  assert.equal(listings[0].server, 'https://ghe.example.invalid');
});

test('Enterprise tab clones a direct HTTPS or SSH URL through Git credentials without account sign-in', async () => {
  const clones = [], logins = [], listings = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': request => { logins.push(request); return { status: 'failed' }; },
    'rocketbrain.cloneListRepositories': request => { listings.push(request); return { status: 'failed' }; },
    'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click();
  field('Token').value = 'private-fixture-token'; field('Token').listeners.get('input')();
  action('Use existing Git credentials or SSH…').click();
  assert.ok(field('Enterprise repository URL'));
  assert.equal(field('Token'), undefined);
  assert.equal(action('Use account login…') !== undefined, true);
  field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
  for (const [url, server] of [
    ['https://ghe.example.invalid/team/project.git', 'https://ghe.example.invalid'],
    ['git@ghe.example.invalid:team/project.git', 'https://ghe.example.invalid'],
    ['ssh://git@ghe.example.invalid/team/project.git', 'https://ghe.example.invalid'],
    ['ssh://ghe.example.invalid/team/project.git', 'https://ghe.example.invalid'],
    ['octocorp@octocorp.ghe.com:team/project.git', 'https://octocorp.ghe.com'],
    ['ssh://octocorp@octocorp.ghe.com/team/project.git', 'https://octocorp.ghe.com']
  ]) {
    const remote = field('Enterprise repository URL');
    remote.value = url; remote.listeners.get('input')();
    assert.equal(action('Clone').disabled, false, url);
    action('Clone').click(); await flush(); await flush();
    assert.deepEqual({ provider: clones.at(-1).provider, url: clones.at(-1).url,
      server: clones.at(-1).server, credentialMode: clones.at(-1).credentialMode },
    { provider: 'githubEnterprise', url, server, credentialMode: 'git' });
    assert.equal(clones.at(-1).token, undefined);
    assert.equal(clones.at(-1).accountId, undefined);
  }
  for (const invalid of ['https://user@ghe.example.invalid/team/project.git',
    'https://ghe.example.invalid/team/project.git?token=fixture', 'http://ghe.example.invalid/team/project.git',
    'git@octocorp.ghe.com:team/project.git',
    'ssh://octocorp.ghe.com/team/project.git']) {
    const remote = field('Enterprise repository URL');
    remote.value = invalid; remote.listeners.get('input')();
    assert.equal(action('Clone').disabled, true, invalid);
  }
  assert.deepEqual(logins, []);
  assert.deepEqual(listings, []);
  assert.equal(JSON.stringify(clones).includes('private-fixture-token'), false);
});

test('Enterprise direct Git draft and saved account clone remain separate when switching methods', async () => {
  const accountId = 'a'.repeat(64), clones = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [{
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid', accountLabel: 'Saved', accountId
    }] }),
    'rocketbrain.cloneListRepositories': () => ({ status: 'listed', repositories: [{
      name: 'team/account-project', url: 'https://ghe.example.invalid/team/account-project.git'
    }] }),
    'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog'); await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  action('Use existing Git credentials or SSH…').click();
  field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
  const direct = field('Enterprise repository URL');
  direct.value = 'git@ghe.example.invalid:team/direct.git'; direct.listeners.get('input')();
  assert.equal(action('Clone').disabled, false);
  action('Use account login…').click(); await flush();
  assert.ok(action('team/account-project'));
  action('team/account-project').click();
  action('Clone').click(); await flush(); await flush();
  assert.equal(clones.at(-1).credentialMode, 'account');
  assert.equal(clones.at(-1).accountId, accountId);
  action('Use existing Git credentials or SSH…').click();
  assert.equal(field('Enterprise repository URL').value, 'git@ghe.example.invalid:team/direct.git');
  action('Clone').click(); await flush(); await flush();
  assert.equal(clones.at(-1).credentialMode, 'git');
  assert.equal(clones.at(-1).accountId, undefined);
  assert.equal(clones.at(-1).url, 'git@ghe.example.invalid:team/direct.git');
});

test('GitHub Enterprise account repository selected as SSH uses Git key while preserving account browsing', async () => {
  const accountId = 'b'.repeat(64), clones = [], listings = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [{
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid', accountLabel: 'Saved', accountId
    }] }),
    'rocketbrain.cloneListRepositories': request => { listings.push(request); return { status: 'listed', repositories: [{
      name: 'team/project', url: 'git@ghe.example.invalid:team/project.git'
    }] }; },
    'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog'); await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  assert.equal(listings.length, 1);
  action('team/project').click();
  field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
  action('Clone').click(); await flush(); await flush();
  assert.equal(clones[0].credentialMode, 'git');
  assert.equal(clones[0].accountId, undefined);
  assert.equal(clones[0].url, 'git@ghe.example.invalid:team/project.git');
});

test('GitHub SSH preference stages Apply and Cancel in IntelliJ Settings', async () => {
  const key = 'rocketbrain.github.cloneUsingSsh', writes = [];
  const configurationService = {
    keys: () => ({ default: [key] }), inspect: () => ({ defaultValue: false, userValue: undefined }),
    async updateValue(setting, value, target) { writes.push([setting, value, target]); }
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService,
    externalCommands: { 'rocketbrain.cloneAccountsDetailed': () => ({ status: 'listed', accounts: [] }) } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = () => descendants(dialog()).find(element =>
    element.attributes.get('aria-label') === 'Clone git repositories using ssh');
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'github-accounts' });
  await flush();
  assert.equal(field().checked, false);
  field().checked = true; field().listeners.get('change')();
  button('Cancel').click();
  assert.deepEqual(writes, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'github-accounts' });
  await flush();
  assert.equal(field().checked, false);
  field().checked = true; field().listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [[key, true, 2]]);
  button('Cancel').click();
});

test('Git Settings Browse and Test use the selected executable while Apply persists the path', async () => {
  const key = 'rocketbrain.git.executablePath', writes = [], checks = [];
  const saved = { value: '' };
  const workbench = createWorkbench('intellij', false, 1, [], {
    configurationService: {
      keys: () => ({ default: [key] }),
      inspect: () => ({ defaultValue: '', userValue: saved.value }),
      getValue: requested => requested === key ? saved.value : undefined,
      async updateValue(setting, value, target) {
        if (setting === key) { writes.push([setting, value, target]); saved.value = value; }
      }
    },
    fileDialogService: { async showOpenDialog(options) {
      assert.equal(options.title, 'Select Git executable');
      return [{ fsPath: String.raw`C:\Tools\Git\bin\git.exe` }];
    } },
    externalCommands: { 'rocketbrain.git.testExecutable': input => {
      checks.push(input.path); return { status: 'available', version: 'git version 2.51.0' };
    } }
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.tag === 'input' &&
    element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'git' });
  assert.equal(field('Path to Git executable').value, '');
  assert.ok(descendants(dialog()).some(element =>
    element.className === 'rb-settings-field rb-settings-git-executable-field'),
    'Git executable field uses the Browse button layout');
  button('Browse…').click(); await flush();
  assert.equal(field('Path to Git executable').value, String.raw`C:\Tools\Git\bin\git.exe`);
  button('Test').click(); await flush();
  assert.deepEqual(checks, [String.raw`C:\Tools\Git\bin\git.exe`]);
  assert.ok(descendants(dialog()).some(element => element.textContent === 'git version 2.51.0'));
  button('Cancel').click();
  assert.deepEqual(writes, []);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'git' });
  field('Path to Git executable').value = String.raw`\\wsl$\Ubuntu\usr\bin\git`;
  field('Path to Git executable').listeners.get('input')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes, [[key, String.raw`\\wsl$\Ubuntu\usr\bin\git`, 2]]);
  button('Cancel').click();
});

test('Git Settings ignores a delayed Test result after the executable path changes', async () => {
  const key = 'rocketbrain.git.executablePath', calls = [], writes = [];
  let finishFirst;
  const workbench = createWorkbench('intellij', false, 1, [], {
    configurationService: {
      keys: () => ({ default: [key] }),
      inspect: () => ({ defaultValue: '', userValue: undefined }),
      getValue: () => '',
      async updateValue(setting, value, target) {
        if (setting === key) writes.push([setting, value, target]);
      }
    },
    externalCommands: { 'rocketbrain.git.testExecutable': input => {
      calls.push(input.path);
      return calls.length === 1 ? new Promise(resolve => { finishFirst = resolve; }) :
        { status: 'available', version: 'git version second path' };
    } }
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = () => descendants(dialog()).find(element => element.attributes.get('aria-label') ===
    'Path to Git executable');
  const button = label => descendants(dialog()).find(element => element.tag === 'button' &&
    element.textContent === label);
  const status = () => descendants(dialog()).find(element => element.attributes.get('role') === 'status');
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'git' });
  field().value = String.raw`C:\Tools\GitA\git.exe`; field().listeners.get('input')();
  button('Test').click(); await flush();
  assert.deepEqual(calls, [String.raw`C:\Tools\GitA\git.exe`]);
  assert.equal(status().textContent, 'Testing Git…');
  field().value = String.raw`C:\Tools\GitB\git.exe`; field().listeners.get('input')();
  assert.equal(status().textContent, '');
  finishFirst({ status: 'available', version: 'git version first path' }); await flush();
  assert.equal(status().textContent, '', 'a previous path must not appear tested');
  button('Test').click(); await flush();
  assert.deepEqual(calls, [String.raw`C:\Tools\GitA\git.exe`, String.raw`C:\Tools\GitB\git.exe`]);
  assert.equal(status().textContent, 'git version second path');
  button('Cancel').click();
  assert.deepEqual(writes, []);
});

test('Repository URL route clones Enterprise HTTPS with Git Credential Manager without account login', async () => {
  const clones = [], logins = [], listings = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': request => { logins.push(request); return { status: 'failed' }; },
    'rocketbrain.cloneListRepositories': request => { listings.push(request); return { status: 'failed' }; },
    'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  const urlTab = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'Repository URL'));
  enterprise.click();
  assert.ok(field('Token'));
  assert.equal(field('Authentication method'), undefined);
  assert.equal(action('Use GitHub CLI'), undefined);
  urlTab.click();
  assert.equal(field('Token'), undefined);
  field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
  const url = field('URL');
  url.value = 'https://ghe.example.invalid/team/project.git'; url.listeners.get('input')();
  assert.equal(action('Clone').disabled, false);
  action('Clone').click();
  await flush(); await flush();
  assert.equal(clones.length, 1);
  assert.equal(clones[0].provider, 'url');
  assert.equal(clones[0].server, undefined);
  assert.equal(clones[0].url, 'https://ghe.example.invalid/team/project.git');
  assert.equal(clones[0].credentialMode, undefined);
  assert.equal(clones[0].accountId, undefined);
  assert.equal(clones[0].token, undefined);
  assert.deepEqual(logins, []);
  assert.deepEqual(listings, []);
});

test('Repository URL route accepts Enterprise SSH remotes with the configured Git key', async () => {
  const clones = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
  const enterRemote = value => {
    const input = field('URL');
    input.value = value; input.listeners.get('input')();
    return action('Clone').disabled;
  };
  assert.equal(enterRemote('git@ghe.example.invalid:team/project.git'), false);
  action('Clone').click();
  await flush(); await flush();
  assert.equal(enterRemote('ssh://git@ghe.example.invalid/team/project.git'), false);
  action('Clone').click();
  await flush(); await flush();
  assert.deepEqual(clones.map(item => [item.provider, item.url, item.credentialMode, item.token]), [
    ['url', 'git@ghe.example.invalid:team/project.git', undefined, undefined],
    ['url', 'ssh://git@ghe.example.invalid/team/project.git', undefined, undefined]
  ]);
});

test('Enterprise host and HTTPS server forms enable token generation and identify the same account', async () => {
  for (const server of ['ghe.example.invalid', 'https://ghe.example.invalid']) {
    const logins = [], listings = [], clones = [], opened = [];
    const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
      'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
      'rocketbrain.cloneAuthenticate': request => {
        logins.push(request); return { status: 'connected', accountLabel: 'Team' };
      },
      'rocketbrain.cloneListRepositories': request => {
        listings.push(request); return { status: 'listed', repositories: [
          { name: 'team/project', url: 'https://ghe.example.invalid/team/project.git' }
        ] };
      },
      'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
      'rocketbrain.cloneStatus': () => ({ phase: 'starting' }),
      'vscode.open': uri => { opened.push(uri.toString()); }
    } });
    await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
    await flush();
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
    const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
    const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
    const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
      descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
    enterprise.click();
    field('Server').value = 'http://ghe.example.invalid'; field('Server').listeners.get('input')();
    assert.equal(action('Generate…').disabled, true);
    field('Server').value = server; field('Server').listeners.get('input')();
    assert.equal(action('Generate…').disabled, false);
    action('Generate…').click(); await flush();
    assert.deepEqual(opened, ['https://ghe.example.invalid/settings/tokens/new']);
    field('Token').value = 'fixture-token'; field('Token').listeners.get('input')();
    action('Log In').click(); await flush(); await flush(); await flush();
    assert.equal(logins[0].server, 'https://ghe.example.invalid');
    assert.equal(logins[0].token, 'fixture-token');
    assert.equal(listings[0].server, 'https://ghe.example.invalid');
    action('team/project').click();
    field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
    assert.equal(action('Clone').disabled, false);
    action('Clone').click(); await flush(); await flush();
    assert.equal(clones.length, 1);
    assert.equal(clones[0].server, 'https://ghe.example.invalid');
    assert.equal(clones[0].url, 'https://ghe.example.invalid/team/project.git');
    assert.equal(clones[0].token, undefined, 'token stays in the account authentication command');
    assert.equal(JSON.stringify(clones).includes('fixture-token'), false);
  }
});

test('Enterprise login draft never passes its server or token into Repository URL clones', async () => {
  const remotes = ['https://ghe.example.invalid/team/project.git',
    'git@ghe.example.invalid:team/project.git', 'ssh://git@ghe.example.invalid/team/project.git'];
  for (const server of ['ghe.example.invalid', 'https://ghe.example.invalid']) {
    const clones = [];
    const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
      'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
      'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
      'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
    } });
    await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
    await flush();
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
    const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
    const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
    const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
      descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
    const urlTab = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
      descendants(element).some(child => child.textContent === 'Repository URL'));
    enterprise.click();
    field('Server').value = server; field('Server').listeners.get('input')();
    field('Token').value = 'fixture-token'; field('Token').listeners.get('input')();
    urlTab.click();
    field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
    const remote = field('URL');
    for (const url of remotes) {
      remote.value = url; remote.listeners.get('input')();
      assert.equal(action('Clone').disabled, false, `must accept ${url} from Repository URL`);
      action('Clone').click(); await flush(); await flush();
    }
    assert.deepEqual(clones.map(item => item.url), remotes);
    assert.ok(clones.every(item => item.provider === 'url' && item.server === undefined &&
      item.credentialMode === undefined && item.token === undefined && item.accountId === undefined));
    assert.equal(JSON.stringify(clones).includes('fixture-token'), false);
  }
});

test('Repository URL clone stays separate from a saved Enterprise account selection', async () => {
  const clones = [], listings = [];
  const accountId = 'a'.repeat(64);
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [{
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid', accountLabel: 'Saved', accountId
    }] }),
    'rocketbrain.cloneListRepositories': request => {
      listings.push(request);
      return { status: 'listed', repositories: [{
        name: 'team/project', url: 'https://ghe.example.invalid/team/project.git'
      }] };
    },
    'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  const urlTab = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'Repository URL'));
  field('URL').value = 'git@ghe.example.invalid:team/other.git'; field('URL').listeners.get('input')();
  field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
  enterprise.click();
  await flush(); await flush();
  action('team/project').click();
  urlTab.click();
  assert.equal(field('URL').value, 'git@ghe.example.invalid:team/other.git');
  const listsBeforeClone = listings.length;
  action('Clone').click();
  await flush(); await flush();
  assert.equal(listings.length, listsBeforeClone);
  assert.equal(clones[0].provider, 'url');
  assert.equal(clones[0].credentialMode, undefined);
  assert.equal(clones[0].accountId, undefined);
  enterprise.click();
  assert.equal(field('Authentication method'), undefined);
  assert.ok(action('team/project'));
  assert.equal(action('Clone').disabled, false);
  const submodules = field('Clone submodules');
  assert.equal(submodules.checked, true);
  submodules.checked = false;
  submodules.listeners.get('change')();
  action('Clone').click();
  await flush(); await flush();
  assert.equal(clones[1].credentialMode, 'account');
  assert.equal(clones[1].accountId, accountId);
  assert.equal(clones[1].recurseSubmodules, false);
});

test('Clone dialog defaults to submodules and can send an explicit opt-out', async () => {
  const requests = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneRepository': request => { requests.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const submodules = field('Clone submodules');
  assert.ok(submodules);
  assert.equal(submodules.checked, true);
  field('URL').value = 'https://example.invalid/team/repo.git'; field('URL').listeners.get('input')();
  field('Clone into').value = 'C:\\Projects\\repo'; field('Clone into').listeners.get('input')();
  action('Clone').click();
  await flush(); await flush();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].recurseSubmodules, true);
  field('Clone submodules').checked = false;
  field('Clone submodules').listeners.get('change')();
  action('Clone').click();
  await flush(); await flush();
  assert.equal(requests.length, 2);
  assert.equal(requests[1].recurseSubmodules, false);
});

test('Enterprise login warns when repository search is incomplete', async () => {
  const logins = [], listings = [], clones = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': request => { logins.push(request); return { status: 'connected', accountLabel: 'Team' }; },
    'rocketbrain.cloneListRepositories': request => {
      listings.push(request);
      if (request.query) return { status: 'listed', searched: true, truncated: false,
        repositories: [{ name: 'team/late-project', url: 'https://git.example.invalid/team/late-project.git' }] };
      return { status: 'listed', truncated: true,
        repositories: [{ name: 'team/service', url: 'https://git.example.invalid/team/service.git' }] };
    },
    'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ status: 'progress', phase: 'connecting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  field('URL').value = 'https://git.example.invalid/team/previous.git'; field('URL').listeners.get('input')();
  field('Clone into').value = 'C:\\Projects\\manual-target'; field('Clone into').listeners.get('input')();
  enterprise.click();
  field('Server').value = 'https://git.example.invalid'; field('Server').listeners.get('input')();
  field('Token').value = 'fixture-token'; field('Token').listeners.get('input')();
  assert.equal(descendants(dialog).some(element => element.className === 'rb-clone-remember-token'), false);
  action('Log In').click();
  await flush(); await flush(); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(logins)), [{
    provider: 'githubEnterprise', server: 'https://git.example.invalid',
    token: 'fixture-token', rememberToken: true
  }]);
  assert.equal(listings.length, 1);
  assert.ok(descendants(dialog).some(element => element.className.includes('rb-clone-repository-truncated') &&
    element.textContent.includes('search this server')));
  assert.ok(action('Use Repository URL…'));
  field('Search repositories').value = 'late-project'; field('Search repositories').listeners.get('input')();
  await new Promise(resolve => setTimeout(resolve, 390)); await flush();
  assert.equal(listings.length, 2);
  assert.equal(listings[1].query, 'late-project');
  assert.ok(action('team/late-project'), 'server search must expose a repository absent from the loaded list');
  action('team/late-project').click();
  assert.equal(field('Clone into').value, 'C:\\Projects\\manual-target');
  assert.equal(action('Clone').disabled, false);
  action('Clone').click();
  await flush(); await flush();
  assert.equal(clones.length, 1);
  assert.equal(clones[0].provider, 'githubEnterprise');
  assert.equal(clones[0].url, 'https://git.example.invalid/team/late-project.git');
  assert.equal(clones[0].credentialMode, 'account');
  assert.equal(clones[0].recurseSubmodules, true);
  assert.equal(clones[0].token, undefined, 'The token stays in the backend account session');
  action('Use Repository URL…').click();
  assert.equal(field('URL').value, 'https://git.example.invalid/team/previous.git',
    'Selecting an Enterprise repository must not replace the URL tab draft');
  assert.equal(field('Clone into').value, 'C:\\Projects\\manual-target');
});

test('Enterprise repository dialog loads later pages without duplicating earlier entries', async () => {
  const pages = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [
      { provider: 'githubEnterprise', server: 'https://ghe.example.invalid', accountLabel: 'Team' }
    ] }),
    'rocketbrain.cloneListRepositories': request => {
      pages.push(request);
      const first = { name: 'team/first', url: 'https://ghe.example.invalid/team/first.git' };
      return request.page === 2 ? { status: 'listed', page: 2, repositories: [first,
        { name: 'team/later', url: 'https://ghe.example.invalid/team/later.git' }] } :
        { status: 'listed', page: 1, nextPage: 2, truncated: true, repositories: [first] };
    },
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  assert.ok(action('Load more'));
  action('Load more').click(); await flush(); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(pages)), [
    { provider: 'githubEnterprise', server: 'https://ghe.example.invalid' },
    { provider: 'githubEnterprise', server: 'https://ghe.example.invalid', page: 2 },
  ]);
  assert.equal(descendants(dialog).filter(element => element.tag === 'button' && element.textContent === 'team/first').length, 1);
  assert.ok(action('team/later'));
  assert.equal(action('Load more'), undefined);
});

test('Enterprise clone keeps two users on one server distinct through list, search, page, and clone', async () => {
  const server = 'https://ghe.example.invalid';
  const firstId = 'a'.repeat(64), secondId = 'b'.repeat(64);
  const requests = [], clones = [];
  const first = { name: 'team/first', url: `${server}/team/first.git` };
  const second = { name: 'team/second', url: `${server}/team/second.git` };
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [
      { provider: 'githubEnterprise', server, accountLabel: 'First', accountId: firstId },
      { provider: 'githubEnterprise', server, accountLabel: 'Second', accountId: secondId }
    ] }),
    'rocketbrain.cloneListRepositories': request => {
      requests.push(request);
      if (request.query) return { status: 'listed', searched: true, repositories: [second] };
      if (request.page === 2) return { status: 'listed', page: 2, repositories: [second] };
      return { status: 'listed', page: 1, nextPage: 2, truncated: true,
        repositories: [request.accountId === firstId ? first : second] };
    },
    'rocketbrain.cloneRepository': request => { clones.push(request); return { status: 'cancelled' }; }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  assert.equal(requests[0].accountId, firstId);
  let accountSelect = field('Account');
  assert.deepEqual(accountSelect.children.map(option => option.value), [firstId, secondId]);
  accountSelect.value = secondId; accountSelect.listeners.get('change')();
  await flush(); await flush();
  assert.equal(requests.at(-1).accountId, secondId);
  assert.ok(action('team/second'));
  assert.equal(action('team/first'), undefined);
  field('Search repositories').value = 'second'; field('Search repositories').listeners.get('input')();
  await new Promise(resolve => setTimeout(resolve, 380)); await flush();
  assert.equal(requests.at(-1).accountId, secondId);
  assert.equal(requests.at(-1).query, 'second');
  field('Search repositories').value = ''; field('Search repositories').listeners.get('input')();
  action('Load more').click(); await flush(); await flush();
  assert.equal(requests.at(-1).accountId, secondId);
  assert.equal(requests.at(-1).page, 2);
  action('team/second').click();
  field('Clone into').value = 'C:\\Projects\\second'; field('Clone into').listeners.get('input')();
  action('Clone').click(); await flush(); await flush();
  assert.equal(clones.length, 1);
  assert.equal(clones[0].accountId, secondId);
  assert.equal(clones[0].server, server);
});

test('Enterprise clone starts with the project default identity when two users share a server', async () => {
  const server = 'https://ghe.example.invalid';
  const firstId = 'a'.repeat(64), defaultId = 'b'.repeat(64);
  const listings = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [
      { provider: 'githubEnterprise', server, accountLabel: 'First', accountId: firstId },
      { provider: 'githubEnterprise', server, accountLabel: 'Default', accountId: defaultId }
    ] }),
    'rocketbrain.cloneAccountsDetailed': () => ({ status: 'listed', accounts: [
      { id: firstId, provider: 'githubEnterprise', server, accountLabel: 'First', defaultForProject: false },
      { id: defaultId, provider: 'githubEnterprise', server, accountLabel: 'Default', defaultForProject: true }
    ] }),
    'rocketbrain.cloneListRepositories': request => {
      listings.push(request); return { status: 'listed', repositories: [] };
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  assert.equal(listings.length, 1);
  assert.equal(listings[0].accountId, defaultId);
  const accountSelect = descendants(dialog).find(element => element.attributes.get('aria-label') === 'Account');
  assert.equal(accountSelect.value, defaultId);
});

test('Enterprise clone pairs the project default server with its account ID', async () => {
  const firstServer = 'https://first.example.invalid', defaultServer = 'https://default.example.invalid';
  const firstId = 'a'.repeat(64), defaultId = 'b'.repeat(64);
  const listings = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [
      { provider: 'githubEnterprise', server: firstServer, accountLabel: 'First', accountId: firstId },
      { provider: 'githubEnterprise', server: defaultServer, accountLabel: 'Default', accountId: defaultId }
    ] }),
    'rocketbrain.cloneAccountsDetailed': () => ({ status: 'listed', accounts: [
      { id: firstId, provider: 'githubEnterprise', server: firstServer, accountLabel: 'First', defaultForProject: false },
      { id: defaultId, provider: 'githubEnterprise', server: defaultServer,
        accountLabel: 'Default', defaultForProject: true }
    ] }),
    'rocketbrain.cloneListRepositories': request => {
      listings.push(request); return { status: 'listed', repositories: [] };
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  assert.equal(listings.length, 1);
  assert.equal(listings[0].server, defaultServer);
  assert.equal(listings[0].accountId, defaultId);
});

test('Enterprise clone ignores a late list after choosing another user on the same server', async () => {
  const server = 'https://ghe.example.invalid';
  const firstId = 'a'.repeat(64), secondId = 'b'.repeat(64);
  let finishFirst;
  const firstList = new Promise(resolve => { finishFirst = resolve; });
  const requests = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [
      { provider: 'githubEnterprise', server, accountLabel: 'First', accountId: firstId },
      { provider: 'githubEnterprise', server, accountLabel: 'Second', accountId: secondId }
    ] }),
    'rocketbrain.cloneListRepositories': request => {
      requests.push(request);
      return request.accountId === firstId ? firstList : { status: 'listed', repositories: [
        { name: 'team/current', url: `${server}/team/current.git` }
      ] };
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush();
  assert.equal(requests[0].accountId, firstId);
  field('Account').value = secondId; action('Use saved account').click();
  await flush(); await flush();
  assert.equal(requests[1].accountId, secondId);
  assert.ok(action('team/current'));
  finishFirst({ status: 'listed', repositories: [{ name: 'team/stale', url: `${server}/team/stale.git` }] });
  await flush();
  assert.ok(action('team/current'));
  assert.equal(action('team/stale'), undefined);
});

test('Enterprise login selects the newly authenticated user ID when another user shares its server', async () => {
  const server = 'https://ghe.example.invalid';
  const firstId = 'a'.repeat(64), secondId = 'b'.repeat(64);
  let accounts = [{ provider: 'githubEnterprise', server, accountLabel: 'First', accountId: firstId }];
  const listings = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts }),
    'rocketbrain.cloneAuthenticate': () => {
      accounts = [...accounts, { provider: 'githubEnterprise', server, accountLabel: 'Second', accountId: secondId }];
      return { status: 'connected', accountLabel: 'Second' };
    },
    'rocketbrain.cloneListRepositories': request => {
      listings.push(request);
      return { status: 'listed', repositories: [{ name: 'team/repo', url: `${server}/team/repo.git` }] };
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  assert.equal(listings[0].accountId, firstId);
  action('Add account…').click();
  field('Server').value = server; field('Server').listeners.get('input')();
  field('Token').value = 'second-fixture-token'; field('Token').listeners.get('input')();
  action('Log In').click(); await flush(); await flush(); await flush();
  assert.equal(listings.at(-1).accountId, secondId);
  assert.equal(field('Account').value, secondId);
});

test('Enterprise repository search ignores a late result from the prior query', async () => {
  let completeOld;
  const oldSearch = new Promise(resolve => { completeOld = resolve; });
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [
      { provider: 'githubEnterprise', server: 'https://ghe.example.invalid', accountLabel: 'Team' }
    ] }),
    'rocketbrain.cloneListRepositories': request => request.query === 'older' ? oldSearch :
      request.query === 'newer' ? { status: 'listed', searched: true,
        repositories: [{ name: 'team/newer', url: 'https://ghe.example.invalid/team/newer.git' }] } :
        { status: 'listed', repositories: [] }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  field('Search repositories').value = 'older'; field('Search repositories').listeners.get('input')();
  await new Promise(resolve => setTimeout(resolve, 380));
  field('Search repositories').value = 'newer'; field('Search repositories').listeners.get('input')();
  await new Promise(resolve => setTimeout(resolve, 380)); await flush();
  assert.ok(descendants(dialog).some(element => element.tag === 'button' && element.textContent === 'team/newer'));
  completeOld({ status: 'listed', searched: true,
    repositories: [{ name: 'team/older', url: 'https://ghe.example.invalid/team/older.git' }] });
  await flush();
  assert.equal(field('Search repositories').value, 'newer');
  assert.equal(descendants(dialog).some(element => element.tag === 'button' && element.textContent === 'team/older'), false);
});

test('Enterprise login ignores an old server response after the server changes', async () => {
  let resolveOldLogin;
  const oldLogin = new Promise(resolve => { resolveOldLogin = resolve; });
  const logins = [], cancellations = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': request => {
      logins.push(request);
      return logins.length === 1 ? oldLogin : { status: 'connected', accountLabel: 'New account' };
    },
    'rocketbrain.cancelCloneAuthentication': () => {
      cancellations.push('cancel-requested'); return { status: 'cancel-requested' };
    },
    'rocketbrain.cloneListRepositories': request => ({ status: 'listed', repositories: [
      { name: 'team/new', url: `${request.server}/team/new.git` }
    ] })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click();
  field('Server').value = 'https://old.example.invalid'; field('Server').listeners.get('input')();
  field('Token').value = 'old-fixture-token'; field('Token').listeners.get('input')();
  action('Log In').click(); await flush();
  field('Server').value = 'https://new.example.invalid'; field('Server').listeners.get('input')();
  assert.deepEqual(cancellations, ['cancel-requested']);
  assert.equal(field('Token').value, '', 'a token entered for the previous server is cleared');
  resolveOldLogin({ status: 'connected', accountLabel: 'Old account' });
  await flush();
  assert.equal(field('Search repositories'), undefined, 'the old server must not connect the new server UI');
  assert.equal(action('Log In').disabled, false);
  field('Token').value = 'new-fixture-token'; field('Token').listeners.get('input')();
  action('Log In').click(); await flush(); await flush();
  assert.deepEqual(logins.map(request => request.server), [
    'https://old.example.invalid', 'https://new.example.invalid'
  ]);
  assert.ok(action('team/new'));
  assert.equal(action('team/old'), undefined);
});

test('Enterprise repository refresh ignores a late list after leaving and returning to the account', async () => {
  let resolveOldList;
  const oldList = new Promise(resolve => { resolveOldList = resolve; });
  let listings = 0;
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [
      { provider: 'githubEnterprise', server: 'https://ghe.example.invalid', accountLabel: 'Team' }
    ] }),
    'rocketbrain.cloneListRepositories': () => ++listings === 1 ? oldList :
      { status: 'listed', repositories: [
        { name: 'team/current', url: 'https://ghe.example.invalid/team/current.git' }
      ] }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const tab = label => descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === label));
  tab('GitHub Enterprise').click(); await flush();
  assert.equal(listings, 1);
  tab('Repository URL').click();
  tab('GitHub Enterprise').click(); await flush(); await flush();
  assert.equal(listings, 2);
  assert.ok(action('team/current'));
  resolveOldList({ status: 'listed', repositories: [
    { name: 'team/stale', url: 'https://ghe.example.invalid/team/stale.git' }
  ] });
  await flush();
  assert.ok(action('team/current'));
  assert.equal(action('team/stale'), undefined);
});

test('closing Clone during Enterprise account sign-in requests backend cancellation', async () => {
  let releaseAuthentication;
  const pendingAuthentication = new Promise(resolve => { releaseAuthentication = resolve; });
  const cancellations = [];
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': () => pendingAuthentication,
    'rocketbrain.cancelCloneAuthentication': () => {
      cancellations.push('cancel-requested'); return { status: 'cancel-requested' };
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click();
  field('Server').value = 'https://git.example.invalid'; field('Server').listeners.get('input')();
  field('Token').value = 'fixture-token'; field('Token').listeners.get('input')();
  action('Log In').click();
  await flush();
  action('Cancel').click();
  await flush();
  assert.deepEqual(cancellations, ['cancel-requested']);
  assert.equal(descendants(workbench.root).includes(dialog), false);
  releaseAuthentication({ status: 'connected', accountLabel: 'late-account' });
  await flush();
  assert.equal(descendants(workbench.root).includes(dialog), false,
    'A late account response must not reopen a closed Clone dialog');
});

test('Clone dialog shows destination and commit controls before accepting a repository URL', async () => {
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneDefaultParent': () => 'C:\\Projects',
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush(); await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  assert.ok(dialog, 'Clone command opens a central dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  assert.ok(field('URL'), 'Repository URL field is present');
  assert.ok(field('Clone into'), 'Destination field is present before input');
  assert.ok(field('Commits to clone'), 'Shallow history field is present before input');
  assert.ok(action('Clone'), 'Clone action is present before input');
  assert.ok(action('Cancel'), 'Cancel action is present before input');
  assert.equal(action('Clone').disabled, true);
  field('URL').value = 'file:///C:/remote.git'; field('URL').listeners.get('input')();
  field('Clone into').value = 'C:\\Projects\\local-copy'; field('Clone into').listeners.get('input')();
  assert.equal(action('Clone').disabled, false);
  action('Cancel').click();
  assert.equal(descendants(workbench.root).some(element => element.className === 'rb-clone-dialog'), false);
});

test('Clone destination buttons render in a TrustedHTML-restricted workbench', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialogOf = workbench => descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const find = (dialog, label) => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const assertDestination = dialog => {
    assert.ok(find(dialog, 'Clone into'), 'The destination is rendered without a raw HTML sink');
    const browse = find(dialog, 'Choose parent folder');
    assert.ok(browse);
    assert.equal(browse.children[0].className, 'codicon codicon-folder');
    assert.equal(browse.children[0].attributes.get('aria-hidden'), 'true');
    assert.ok(descendants(dialog).some(element => element.tag === 'button' && element.textContent === 'Cancel'));
  };
  const unconnected = createWorkbench('intellij', false, 0, [], { rejectRawHtml: true,
    externalCommands: { 'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }) } });
  await unconnected.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  assertDestination(dialogOf(unconnected));
  const enterprise = descendants(dialogOf(unconnected)).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click();
  assert.ok(find(dialogOf(unconnected), 'Token'));
  assert.equal(find(dialogOf(unconnected), 'Enterprise repository URL'), undefined);
  assert.equal(descendants(dialogOf(unconnected)).some(element => element.tag === 'button' &&
    element.textContent === 'Use Repository URL…'), false);
  assert.ok(descendants(dialogOf(unconnected)).some(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'Repository URL')));

  const connected = createWorkbench('intellij', false, 0, [], { rejectRawHtml: true,
    externalCommands: {
      'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [{
        provider: 'githubEnterprise', server: 'https://git.example.invalid', accountLabel: 'Fixture Account'
      }] }),
      'rocketbrain.cloneListRepositories': () => ({ status: 'listed', repositories: [] }),
    } });
  await connected.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const connectedEnterprise = descendants(dialogOf(connected)).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  connectedEnterprise.click();
  await flush(); await flush();
  assertDestination(dialogOf(connected));
  assert.ok(find(dialogOf(connected), 'Search repositories'));
});

test('Enterprise Clone shows safe account, list, search, and Git failure stages in its dialog', async () => {
  const secret = 'secret-token https://private.example.invalid/secret';
  let logins = 0, lists = 0, clones = 0;
  const repository = { name: 'team/sample', url: 'https://git.example.invalid/team/sample.git' };
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': () => ++logins === 1 ?
      { status: 'failed', code: 'authentication-failed', message: secret,
        diagnostic: { phase: 'account-identity', category: 'authentication', httpStatus: 401 } } :
      { status: 'connected', accountLabel: 'Team' },
    'rocketbrain.cloneListRepositories': request => request.query ?
      { status: 'failed', code: 'repository-not-found-or-inaccessible', message: secret,
        diagnostic: { phase: 'repository-search', category: 'repository-access', httpStatus: 404 } } :
      ++lists === 1 ? { status: 'failed', code: 'account-access-denied', message: secret,
        diagnostic: { phase: 'repository-list', category: 'authorization-or-rate-limit', httpStatus: 403 } } :
        { status: 'listed', repositories: [repository] },
    'rocketbrain.cloneRepository': () => {
      if (++clones > 1) throw Error(secret);
      return { status: 'failed', code: 'authentication-failed', message: secret,
        diagnostic: { phase: 'git-clone', category: 'authentication', exitCode: 128 } };
    },
    'rocketbrain.cloneStatus': () => ({ status: 'running', phase: secret })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const status = () => descendants(dialog).find(element => element.className === 'rb-clone-status');
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click();
  field('Server').value = 'https://git.example.invalid'; field('Server').listeners.get('input')();
  field('Token').value = 'fixture-token'; field('Token').listeners.get('input')();
  action('Log In').click(); await flush(); await flush();
  assert.match(status().textContent, /^Account sign-in: Authentication failed/);
  assert.doesNotMatch(status().textContent, /secret-token|private\.example/);
  action('Log In').click(); await flush(); await flush(); await flush();
  assert.match(status().textContent, /^Repository list: Access was denied or an API limit was reached/);
  action('Retry').click(); await flush(); await flush();
  field('Search repositories').value = 'missing'; field('Search repositories').listeners.get('input')();
  await new Promise(resolve => setTimeout(resolve, 380)); await flush();
  assert.ok(descendants(dialog).some(element => element.className.includes('rb-clone-repository-search-info') &&
    /^Repository search: The repository was not found/.test(element.textContent)));
  field('Search repositories').value = ''; field('Search repositories').listeners.get('input')();
  action('team/sample').click();
  field('Clone into').value = 'C:\\Projects\\sample'; field('Clone into').listeners.get('input')();
  action('Clone').click(); await flush(); await flush();
  assert.match(status().textContent, /^Git clone: Authentication failed/);
  assert.doesNotMatch(descendants(dialog).map(element => String(element.textContent || '')).join(' '),
    /secret-token|private\.example/);
  action('Clone').click(); await flush(); await flush();
  assert.equal(status().textContent, 'The repository could not be cloned.');
  assert.doesNotMatch(status().textContent, /secret-token|private\.example/);
});

test('Enterprise Clone replaces only the selected account token and retains the repository and destination', async () => {
  const server = 'https://ghe.example.invalid', selectedId = 'a'.repeat(64);
  const repository = { name: 'team/project', url: `${server}/team/project.git` };
  const logins = [], clones = [];
  let attempted = false;
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [
      { provider: 'githubEnterprise', server, accountLabel: 'Team', accountId: selectedId }
    ] }),
    'rocketbrain.cloneListRepositories': () => ({ status: 'listed', repositories: [repository] }),
    'rocketbrain.cloneAuthenticate': request => { logins.push(request);
      return logins.length === 1 ? { status: 'failed', code: 'account-identity-mismatch' } :
        { status: 'connected', accountLabel: 'Team', accountId: selectedId }; },
    'rocketbrain.cloneRepository': request => { clones.push(request);
      if (!attempted) { attempted = true; return { status: 'failed', code: 'authentication-failed',
        diagnostic: { phase: 'git-clone', category: 'authentication' } }; }
      return { status: 'cancelled' }; },
    'rocketbrain.cloneStatus': () => ({ phase: 'starting' })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click(); await flush(); await flush();
  action('team/project').click();
  field('Clone into').value = 'C:\\Projects\\project'; field('Clone into').listeners.get('input')();
  action('Clone').click(); await flush(); await flush();
  assert.ok(action('Replace token…'));
  action('Replace token…').click();
  assert.equal(field('Server').value, server);
  field('Token').value = 'wrong-fixture-token'; field('Token').listeners.get('input')();
  action('Log In').click(); await flush(); await flush();
  assert.equal(logins[0].accountId, selectedId);
  const status = descendants(dialog).find(element => element.className === 'rb-clone-status');
  assert.match(status.textContent, /This token belongs to another account/);
  assert.equal(field('Token').value, '');
  field('Token').value = 'replacement-fixture-token'; field('Token').listeners.get('input')();
  action('Log In').click(); await flush(); await flush(); await flush();
  assert.equal(logins[1].accountId, selectedId);
  assert.equal(logins[1].server, server);
  assert.equal(field('Clone into').value, 'C:\\Projects\\project');
  assert.equal(action('team/project').classList.contains('rb-clone-repository-selected'), true);
  action('Clone').click(); await flush(); await flush();
  assert.equal(clones.length, 2);
  assert.equal(clones[1].url, repository.url);
  assert.equal(clones[1].destination, 'C:\\Projects\\project');
  assert.equal(clones[1].accountId, selectedId);
  assert.doesNotMatch(JSON.stringify(clones), /replacement-fixture-token|wrong-fixture-token/);
});

test('Enterprise Clone explains an SSO restricted repository list without showing its server header', async () => {
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.cloneKnownAccounts': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': () => ({ status: 'connected', accountLabel: 'Team' }),
    'rocketbrain.cloneListRepositories': () => ({ status: 'failed', code: 'sso-authorization-required',
      message: 'private-token https://private.example.invalid/authorize',
      diagnostic: { phase: 'repository-list', category: 'sso-authorization', httpStatus: 403 } })
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  const enterprise = descendants(dialog).find(element => element.className === 'rb-clone-tab' &&
    descendants(element).some(child => child.textContent === 'GitHub Enterprise'));
  enterprise.click();
  field('Server').value = 'https://git.example.invalid'; field('Server').listeners.get('input')();
  field('Token').value = 'fixture-token'; field('Token').listeners.get('input')();
  action('Log In').click(); await flush(); await flush(); await flush();
  const status = descendants(dialog).find(element => element.className === 'rb-clone-status');
  assert.match(status.textContent, /^Repository list: Authorize the selected token or SSH key/);
  assert.doesNotMatch(status.textContent, /private-token|private\.example/);
  assert.ok(action('Use Repository URL…'), 'a Git credential path remains available');
});

test('Clone shows Java import stage without rendering a raw importer error', async () => {
  const workbench = createWorkbench('intellij', false, 0, [], {
    externalCommands: {
      'rocketbrain.cloneStatus': () => ({ status: 'running' }),
      'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination: 'C:\\Projects\\sample' }),
      'rocketbrain.openClonedProject': () => ({ status: 'failed', code: 'import-failed',
        message: 'secret-token https://private.example.invalid/repository',
        diagnostic: { phase: 'java-project-import', category: 'import-error' } }),
    },
    trustService: {
      async setUrisTrust() {},
      async getUriTrustInfo(uri) { return { uri, trusted: true }; },
    },
  });
  const { action, dialog, descendants } = await completeSyntheticClone(workbench);
  action('Trust Project').click(); await flush(); await flush();
  const status = descendants(dialog).find(element => element.className === 'rb-clone-status');
  assert.match(status.textContent, /^Import Java project: The Java project import did not complete/);
  assert.doesNotMatch(status.textContent, /secret-token|private\.example/);
  assert.ok(action('Trust Project'), 'the user can retry after reviewing the import result');
});

test('Clone accepts Java source-root recognition and reports whether it is a separate project', async () => {
  for (const [status, notice] of [
    ['observed-sources', 'Java sources recognized in the cloned project'],
    ['observed-in-parent', 'Java sources recognized in an existing parent project'],
  ]) {
    const workbench = createWorkbench('intellij', false, 0, [], {
      externalCommands: {
        'rocketbrain.cloneStatus': () => ({ status: 'running' }),
        'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination: 'C:\\Projects\\sample' }),
        'rocketbrain.openClonedProject': () => ({ status, path: 'C:\\Projects\\sample',
          sourceRoot: 'C:\\private\\source', message: 'private-test-token' }),
      },
      trustService: {
        async setUrisTrust() {},
        async getUriTrustInfo(uri) { return { uri, trusted: true }; },
      },
    });
    const { action, dialog, descendants } = await completeSyntheticClone(workbench);
    action('Trust Project').click(); await flush(); await flush();
    assert.equal(descendants(workbench.root).includes(dialog), false,
      `${status} should complete the Clone follow-up`);
    const messages = workbench.events.filter(event => event[0] === 'info').map(event => event[1]);
    assert.ok(messages.some(message => message.includes(notice)));
    assert.equal(messages.some(message => /private-test-token|private\\source/.test(message)), false);
  }
});

test('View modes hide and restore workbench parts while Compact persists independently', async () => {
  const profileStorage = new Map();
  const workbench = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain'], [1, 'workbench.panel.output']], { profileStorage });
  await flush();
  const appearance = workbench.menus.filter(row => row.id === 'appearance').map(row => row.item.command?.id);
  for (const command of ['rocketbrain.desktop.toggleFullScreen',
    'rocketbrain.desktop.toggleDistractionFreeMode', 'rocketbrain.desktop.togglePresentationMode',
    'rocketbrain.desktop.toggleZenMode', 'rocketbrain.desktop.toggleCompactMode']) {
    assert.ok(appearance.includes(command));
  }
  await workbench.commands.executeCommand('rocketbrain.desktop.toggleDistractionFreeMode');
  assert.equal(workbench.centered, true);
  assert.equal(workbench.root.classList.contains('rb-distraction-free'), true);
  assert.equal(workbench.visible.has(0), false);
  assert.equal(workbench.visible.has(1), false);
  assert.ok(workbench.events.some(event => event[0] === 'hidden' && event[1] === true &&
    event[2] === 'workbench.parts.statusbar'));
  await workbench.commands.executeCommand('rocketbrain.desktop.toggleDistractionFreeMode');
  assert.equal(workbench.centered, false);
  assert.equal(workbench.root.classList.contains('rb-distraction-free'), false);
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.equal(workbench.visible.get(1), 'workbench.panel.output');

  await workbench.commands.executeCommand('rocketbrain.desktop.togglePresentationMode');
  assert.equal(workbench.root.classList.contains('fullscreen'), true);
  assert.equal(workbench.root.classList.contains('rb-presentation-mode'), true);
  assert.equal(workbench.events.filter(event => event[1] === 'editor.action.fontZoomIn').length, 3);
  await workbench.commands.executeCommand('rocketbrain.desktop.togglePresentationMode');
  assert.equal(workbench.root.classList.contains('fullscreen'), false);
  assert.equal(workbench.events.filter(event => event[1] === 'editor.action.fontZoomOut').length, 3);
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');

  await workbench.commands.executeCommand('rocketbrain.desktop.toggleCompactMode');
  assert.equal(workbench.root.classList.contains('rb-compact-mode'), true);
  assert.equal(profileStorage.get('rocketbrain.workbench.compactMode'), 'true');
  const restored = createWorkbench('intellij', false, 1, [], { profileStorage });
  assert.equal(restored.root.classList.contains('rb-compact-mode'), true);
});

test('View Appearance and Quick Switch share live Enter/Exit labels for Full Screen and Zen', async () => {
  const settings = { pick: 'Exit Full Screen' };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  const labels = () => workbench.menuRegistry.getMenuItems('appearance')
    .filter(item => item.group === '2_view_mode').map(item => item.command.title);
  assert.deepEqual(labels(), ['Enter Full Screen', 'Enter Distraction Free Mode',
    'Enter Presentation Mode', 'Enter Zen Mode', 'Enter Compact Mode']);

  await workbench.commands.executeCommand('rocketbrain.desktop.toggleFullScreen');
  assert.equal(workbench.root.classList.contains('fullscreen'), true);
  assert.equal(labels()[0], 'Exit Full Screen');
  await workbench.commands.executeCommand('rocketbrain.desktop.quickSwitchViewMode');
  assert.equal(workbench.root.classList.contains('fullscreen'), false);
  assert.equal(labels()[0], 'Enter Full Screen');

  await workbench.commands.executeCommand('rocketbrain.desktop.toggleZenMode');
  assert.equal(labels()[3], 'Exit Zen Mode');
  settings.pick = 'Exit Zen Mode';
  await workbench.commands.executeCommand('rocketbrain.desktop.quickSwitchViewMode');
  assert.equal(labels()[3], 'Enter Zen Mode');

  workbench.root.classList.add('fullscreen');
  workbench.updateContext('isFullscreen', true);
  assert.equal(labels()[0], 'Exit Full Screen', 'native full-screen actions refresh the menu through the context');
  workbench.root.classList.remove('fullscreen');
  workbench.updateContext('isFullscreen', false);
  assert.equal(labels()[0], 'Enter Full Screen');
});

test('Quick Switch uses active viewing mode labels and a mode switch restores presentation layout', async () => {
  const settings = { pick: 'Enter Distraction Free Mode' };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.quickSwitchViewMode');
  assert.equal(workbench.root.classList.contains('rb-distraction-free'), true);
  settings.pick = 'Exit Distraction Free Mode';
  await workbench.commands.executeCommand('rocketbrain.desktop.quickSwitchViewMode');
  assert.equal(workbench.root.classList.contains('rb-distraction-free'), false);
  assert.ok(workbench.events.some(event => event[0] === 'pick' && event[1] === 'View Mode' &&
    event[2].includes('Exit Distraction Free Mode')));
  await workbench.commands.executeCommand('rocketbrain.desktop.togglePresentationMode');
  assert.equal(workbench.root.classList.contains('fullscreen'), true);
  workbench.button('Database Mode').click();
  await flush();
  assert.equal(workbench.root.classList.contains('fullscreen'), false);
  assert.equal(workbench.root.classList.contains('rb-presentation-mode'), false);
  assert.equal(workbench.root.dataset.rocketbrainMode, 'database');
});

test('empty Java window shows Home actions and recent projects, then yields to a workspace', async () => {
  const folderUri = { scheme: 'file', fsPath: 'C:\\Projects\\Orders', path: '/C:/Projects/Orders', toString: () => 'file:///C:/Projects/Orders' };
  const remoteUri = { scheme: 'file', fsPath: 'C:\\Projects\\Remote.code-workspace', path: '/C:/Projects/Remote.code-workspace',
    toString: () => 'file:///C:/Projects/Remote.code-workspace' };
  const workbench = createWorkbench('intellij', false, 0, [], {
    pick: 'Spring Project', recentProjects: [{ folderUri, label: 'Orders' },
      { workspace: { configPath: remoteUri }, remoteAuthority: 'ssh-remote+host', label: 'Remote' }]
  });
  const { homeSidebar, homeEditor, events } = workbench;
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const action = label => descendants(homeSidebar).find(element => element.attributes.get('aria-label') === label);
  await flush();
  assert.equal(homeSidebar.hidden, false);
  assert.equal(homeEditor.hidden, false);
  assert.equal(workbench.databaseHomeEditor.hidden, true);
  assert.equal(workbench.partSizes.get('workbench.parts.sidebar').width, 625,
    'Empty Java Home keeps the project/editor divider at the observed position');
  assert.equal(workbench.header.children[2].hidden, true, 'Run configuration is absent before a project opens');
  assert.equal(workbench.header.children[4].hidden, true, 'Run actions are absent before a project opens');
  assert.equal(workbench.button('Home').attributes.get('aria-label'), 'Home');
  assert.equal(workbench.header.children[1].children[0].hidden, true);
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
  for (const label of ['Open', 'New', 'Clone Repository', 'Connect to Remote', 'All Recent']) assert.ok(action(label));
  assert.deepEqual(homeSidebar.children[1].children.map(button => button.attributes.get('aria-label')),
    ['Open', 'New', 'Clone Repository', 'Connect to Remote']);
  assert.equal(homeEditor.querySelector('.rb-home-center').children.length, 1,
    'The center of Home only contains the quick actions');
  const quickActions = descendants(homeEditor).find(element => element.className === 'rb-home-quick-actions');
  assert.deepEqual(quickActions.children.map(button => button.attributes.get('aria-label')),
    ['New Markdown File', 'Open File', 'Open Terminal']);
  const homeSettings = homeEditor.querySelector('.rb-home-settings-footer');
  assert.ok(!homeSidebar.querySelector('.rb-home-settings-footer'),
    'Plugins and Theme belong below the central Home actions, not in the project pane');
  assert.equal(homeEditor.children.at(-1), homeSettings);
  assert.deepEqual(homeSettings.children.map(button => button.attributes.get('aria-label')),
    ['Plugins', 'Theme', 'Keymap']);
  homeSettings.children[2].click();
  await flush();
  const keymapDialog = workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  assert.ok(keymapDialog, 'Home Keymap opens the existing Settings dialog');
  assert.ok(descendants(keymapDialog).some(element =>
    String(element.textContent).includes('Keymap: Windows')));
  descendants(keymapDialog).find(element => element.tag === 'button' && element.textContent === 'Cancel').click();
  await flush();
  assert.ok(!workbench.root.querySelector('.rb-settings-backdrop'));
  assert.deepEqual(homeSidebar.children.map(element => element.className),
    ['rb-home-project-header', 'rb-home-project-actions', 'rb-home-search-row', 'rb-home-recent-list']);
  assert.equal(descendants(homeSidebar).find(element => element.className === 'rb-home-search').placeholder,
    'Search projects');
  assert.equal(homeSidebar.querySelector('.rb-home-search-row').children[0].className, 'codicon codicon-search');
  assert.ok(descendants(homeSidebar).some(element => element.textContent === 'Orders'));
  assert.equal(events.some(event => event[1] === 'rocketbrain.java.setup'), false);

  action('All Recent').click();
  await flush();
  assert.ok(events.some(event => event[0] === 'command' && event[1] === 'workbench.action.openRecent'));

  for (const [label, command] of [
    ['Open', 'rocketbrain.java.openProject'], ['New', 'rocketbrain.spring.createProject']
  ]) {
    action(label).click();
    await flush();
    assert.ok(events.some(event => event[0] === 'command' && event[1] === command));
  }
  action('Clone Repository').click();
  await flush();
  const cloneDialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
  assert.ok(cloneDialog, 'Home Clone opens the central repository dialog');
  assert.equal(events.some(event => event[0] === 'command' && event[1] === 'git.clone'), false);
  descendants(cloneDialog).find(element => element.attributes.get('aria-label') === 'Close').click();
  const recentButtons = descendants(homeSidebar).filter(element => element.className === 'rb-home-recent');
  recentButtons[0].click();
  await flush();
  assert.ok(events.some(event => event[1] === 'rocketbrain.java.openProject' && event[2]?.uri === folderUri));
  recentButtons[1].click();
  await flush();
  const remoteOpen = events.find(event => event[0] === 'open-window');
  assert.equal(remoteOpen?.[1]?.[0]?.workspaceUri, remoteUri);
  assert.deepEqual(JSON.parse(JSON.stringify(remoteOpen?.[2])), { remoteAuthority: 'ssh-remote+host' });
  const search = descendants(homeSidebar).find(element => element.className === 'rb-home-search');
  search.value = 'absent';
  search.listeners.get('input')();
  assert.ok(descendants(homeSidebar).some(element => element.textContent === 'No matching projects'));
  workbench.updateContext('workspaceFolderCount', 1);
  assert.equal(homeSidebar.hidden, true);
  assert.equal(homeEditor.hidden, true);
  assert.equal(workbench.partSizes.get('workbench.parts.sidebar').width, 440);
});

test('Java Home divider stays in the observed position across window sizes and respects View resizing', async () => {
  for (const workbenchWidth of [1456, 1936]) {
    const home = createWorkbench('intellij', false, 0, [], { workbenchWidth });
    await flush();
    assert.equal(home.homeSidebar.hidden, false);
    const homeRight = home.root.querySelector('.rb-home-right-tools');
    assert.equal(home.root.classList.contains('rb-home-default-layout'), true);
    assert.equal(homeRight.hidden, false, 'default Home keeps the notification rail on the right');
    assert.deepEqual(homeRight.children.map(button => button.attributes.get('aria-label')), ['Notifications']);
    assert.equal(home.javaRightTools.hidden, true, 'project-only tools stay off the Home rail');
    assert.deepEqual(home.javaTools.children.map(button => button.attributes.get('aria-label')).slice(0, 3),
      ['Project', 'Structure', 'Commit']);
    assert.ok(home.javaBottomTools.children.some(button => button.attributes.get('aria-label') === 'Terminal'));
    assert.equal(home.partSizes.get('workbench.parts.sidebar').width, 625,
      `Home pane width at ${workbenchWidth}px`);
    homeRight.children[0].click();
    await flush();
    assert.ok(home.events.some(event => event[0] === 'command' && event[1] === 'notifications.showList'));
    await home.commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
    assert.equal(homeRight.hidden, true, 'View hides both Home rails');
    await home.commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
    assert.equal(homeRight.hidden, false, 'View restores the Home right rail');
    home.updateContext('workspaceFolderCount', 1);
    assert.equal(home.partSizes.get('workbench.parts.sidebar').width, 440,
      'opening a project restores its project tool window width');
    assert.equal(homeRight.hidden, true, 'the Home-only rail leaves the project screen');
    assert.equal(home.javaRightTools.hidden, false, 'project tools return to the project right rail');
  }

  const narrowHome = createWorkbench('intellij', false, 0, [], { workbenchWidth: 960 });
  await flush();
  assert.equal(narrowHome.partSizes.get('workbench.parts.sidebar').width, 540,
    'a narrow Home leaves room for the editor');

  const customized = createWorkbench('intellij', false, 1, [], { workbenchWidth: 1456 });
  await flush();
  customized.partSizes.set('workbench.parts.sidebar', { width: 510, height: 800 });
  customized.button('Database Mode').click();
  await flush();
  customized.button('Java Mode').click();
  await flush();
  assert.equal(customized.partSizes.get('workbench.parts.sidebar').width, 510);
  customized.updateContext('workspaceFolderCount', 0);
  assert.equal(customized.homeSidebar.hidden, false);
  assert.equal(customized.root.classList.contains('rb-home-default-layout'), false,
    'a saved View layout keeps its own tool-window placement');
  assert.equal(customized.root.querySelector('.rb-home-right-tools').hidden, true);
  assert.equal(customized.partSizes.get('workbench.parts.sidebar').width, 510,
    'Home honors a width saved through View customization');
  const css = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  assert.match(css, /rb-home-default-layout \.rb-home-editor\s*\{\s*padding-inline-end: 66px;/);
  assert.match(css, /\.rb-home-right-tools\s*\{\s*z-index: 35;/,
    'the notification rail must paint above the Home editor overlay');
  assert.match(css, /rb-home-default-layout \.rb-workbench-tool-rail > \.rb-workbench-tool-group[\s\S]*?not\(\[aria-label='Project'\]\):not\(\[aria-label='Terminal'\]\)/);
});

test('Home and File open the observed remote dialog, and configured SSH and WSL actions reach their backends', async () => {
  const calls = [];
  const probes = [];
  const profile = {id: 'reviewed', user: 'dev', host: 'example.invalid', root: '/srv/project'};
  const workbench = createWorkbench('intellij', false, 0, [], {
    configurationService: {keys: () => ({default: []}), inspect: () => ({}),
      getValue: key => key === 'rocketbrain.sshWorkspace.profiles' ? [profile] : undefined,
      async updateValue() {}},
    externalCommands: {
      'rocketbrain.sshWorkspace.attach': selection => {calls.push(['ssh', selection]); return {scheme: 'rocketbrain-ssh'};},
      'rocketbrain.sshWorkspace.probeHost': request => {probes.push(request); return {kind: 'refused', port: 22};},
      'rocketbrain.wsl.openProject': () => calls.push(['wsl']),
      'rocketbrain.java.openProject': () => calls.push(['local-project']),
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const homeAction = descendants(workbench.homeSidebar).find(element =>
    element.attributes.get('aria-label') === 'Connect to Remote');
  const dialog = () => workbench.root.querySelector('.rb-remote-backdrop')?.children[0];
  const inside = text => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === text);
  const part = className => descendants(dialog()).find(element => element.className === className);
  assert.ok(workbench.menus.some(row => row.id === 'file' &&
    row.item.command?.id === 'rocketbrain.desktop.connectToRemote'));
  await flush();
  homeAction.click();
  await flush();
  assert.ok(dialog(), JSON.stringify(workbench.root.children.map(child => child.className)));
  assert.equal(dialog().attributes.get('aria-label'), 'Connect to Remote');
  assert.equal(dialog().classList.contains('rb-remote-home'), true);
  assert.deepEqual(dialog().querySelector('.rb-remote-tabs').children.map(button => button.textContent),
    ['SSH', 'WSL', 'Dev Container', 'Link']);
  assert.equal(part('rb-remote-support'), undefined, 'the first screen has no implementation note below its actions');
  const host = part('rb-remote-input');
  const configuredHosts = descendants(dialog()).find(element =>
    element.attributes.get('aria-label') === 'Configured SSH hosts');
  assert.deepEqual(part('rb-remote-address-row').children, [host, configuredHosts],
    'SSH input and recent-host arrow share one combo control');
  assert.equal(configuredHosts.attributes.get('aria-expanded'), 'false');
  assert.equal(configuredHosts.attributes.get('aria-controls'), part('rb-remote-host-list').attributes.get('id'));
  host.listeners.get('keydown')({key: 'ArrowDown', preventDefault() {}});
  assert.equal(part('rb-remote-host-list').hidden, false);
  assert.equal(configuredHosts.attributes.get('aria-expanded'), 'true');
  workbench.documentListeners.get('keydown')({key: 'Escape', preventDefault() {}, stopPropagation() {}});
  assert.ok(dialog(), 'the first Escape closes only the saved-host dropdown');
  assert.equal(part('rb-remote-host-list').hidden, true);
  assert.equal(configuredHosts.attributes.get('aria-expanded'), 'false');
  host.listeners.get('keydown')({key: 'ArrowDown', preventDefault() {}});
  host.listeners.get('keydown')({key: 'Escape', preventDefault() {}});
  assert.equal(part('rb-remote-host-list').hidden, true);
  assert.equal(configuredHosts.attributes.get('aria-expanded'), 'false');
  host.value = 'unknown@host'; host.listeners.get('input')(); inside('Connect').click(); await flush();
  assert.equal(probes.length, 1);
  assert.equal(probes[0].address, 'unknown@host');
  assert.equal(host.value, 'unknown@host', 'the entered host remains after a failed attempt');
  const feedback = descendants(dialog()).find(element => element.className === 'rb-remote-feedback');
  assert.equal(feedback.classList.contains('rb-remote-feedback-error'), true);
  assert.ok(descendants(feedback).some(element => /Connection refused/.test(element.textContent)));
  assert.equal(calls.length, 0, 'unknown hosts must not be sent to the configured-profile backend');
  inside('Troubleshooting').click();
  assert.equal(part('rb-remote-feedback-details').hidden, false);
  configuredHosts.click();
  assert.equal(part('rb-remote-host-list').hidden, false);
  inside('dev@example.invalid · reviewed').click();
  assert.equal(host.value, 'dev@example.invalid');
  assert.equal(configuredHosts.attributes.get('aria-expanded'), 'false');
  assert.equal(part('rb-remote-feedback'), undefined);
  inside('Connect').click(); await flush();
  assert.equal(calls[0][0], 'ssh');
  assert.equal(calls[0][1].profileId, 'reviewed');
  assert.equal(dialog(), undefined, 'successful SSH connection closes the entry dialog');
  assert.ok(workbench.events.some(event => event[1] === 'workbench.view.extension.rocketbrain-infrastructure'));

  await workbench.commands.executeCommand('rocketbrain.desktop.connectToRemote');
  inside('WSL').click();
  assert.equal(part('rb-remote-support'), undefined);
  assert.equal(inside('New Project').disabled, true);
  inside('Open…').click(); await flush();
  assert.deepEqual(calls[1], ['wsl']);

  await workbench.commands.executeCommand('rocketbrain.desktop.connectToRemote');
  inside('Dev Container').click();
  assert.equal(part('rb-remote-support'), undefined);
  assert.equal(inside('New Dev Container').disabled, true);
  inside('Open…').click(); await flush();
  assert.deepEqual(calls[2], ['local-project']);

  await workbench.commands.executeCommand('rocketbrain.desktop.connectToRemote');
  inside('Link').click();
  assert.equal(part('rb-remote-support'), undefined);
  assert.equal(inside('Connect').disabled, true);
  inside('Close').click();
  assert.equal(dialog(), undefined);
});

test('Home repairs a moved local recent project only after the replacement opens', async () => {
  const oldUri = { scheme: 'file', fsPath: 'C:\\old\\orders', path: '/c:/old/orders',
    toString: () => 'file:///c:/old/orders' };
  const oldEntry = { folderUri: oldUri, label: 'Orders' };
  let entries = [oldEntry];
  const history = [], opened = [];
  const workspacesService = {
    onDidChangeRecentlyOpened: () => ({ dispose() {} }),
    getRecentlyOpened: async () => ({ workspaces: entries, files: [] }),
    async addRecentlyOpened(recent) { history.push(['add', recent[0].folderUri.fsPath]); entries = [...recent, ...entries]; },
    async removeRecentlyOpened(uris) { history.push(['remove', uris[0].fsPath]);
      entries = entries.filter(item => item.folderUri !== uris[0]); },
  };
  let replacement = { status: 'cancelled', step: 'selection' };
  const workbench = createWorkbench('intellij', false, 0, [], { workspacesService,
    externalCommands: { 'rocketbrain.java.openProject': argument => {
      opened.push(argument);
      return argument.origin === 'recent' ? { status: 'missing', root: oldUri.fsPath } : replacement;
    } } });
  for (let i = 0; i < 3; i++) await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const clickRecent = () => descendants(workbench.homeSidebar)
    .find(element => element.className === 'rb-home-recent').click();
  clickRecent();
  for (let i = 0; i < 4; i++) await flush();
  assert.deepEqual(history, [], 'cancelling the locator leaves recent history unchanged');
  assert.equal(entries[0], oldEntry);
  assert.equal(opened[1].repairMissingRecent, true);
  replacement = { status: 'review-required', root: 'C:\\new\\orders' };
  clickRecent();
  for (let i = 0; i < 4; i++) await flush();
  assert.deepEqual(history, [], 'a project awaiting import review does not replace the old recent row');
  replacement = { status: 'opened', root: 'C:\\new\\orders' };
  clickRecent();
  for (let i = 0; i < 4; i++) await flush();
  assert.deepEqual(history, [['add', 'C:\\new\\orders'], ['remove', oldUri.fsPath]]);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].folderUri.fsPath, 'C:\\new\\orders');
  assert.equal(entries[0].label, 'Orders');
  assert.equal(descendants(workbench.homeSidebar)
    .find(element => element.className === 'rb-home-recent-path').textContent, 'C:\\new\\orders');
});

function projectIconBrowser(png, drawn) {
  const svgNamespace = 'http://www.w3.org/2000/svg';
  return {
    DOMParser: class {
      parseFromString(svg) {
        const names = [...(svg.match(/<svg\s+([^>]+)>/)?.[1] ?? '').matchAll(/([\w:-]+)="([^"]*)"/g)]
          .map(match => ({ name: match[1], value: match[2], prefix: match[1].includes(':') ? 'xlink' : null }));
        const children = svg.includes('<script') ? [{ localName: 'script', namespaceURI: svgNamespace,
          attributes: [], children: [] }] : [{ localName: 'path', namespaceURI: svgNamespace,
          attributes: [{ name: 'd', value: 'M0 0 L64 64', prefix: null }], children: [] }];
        const root = { localName: 'svg', namespaceURI: svgNamespace, attributes: names, children, outerHTML: svg,
          getAttribute(name) { return names.find(attribute => attribute.name === name)?.value ?? null; } };
        return { documentElement: root, getElementsByTagName: () => [] };
      }
    },
    Image: class {
      naturalWidth = 64; naturalHeight = 64;
      set src(value) { this.source = value; queueMicrotask(() => this.onload?.()); }
    },
    canvas: { getContext: () => ({ drawImage: () => drawn.push('draw') }), toDataURL: () => png },
  };
}

test('IntelliJ Home project icon stages SVG selection and deletion, then restores a PNG icon on restart', async () => {
  const folderUri = { scheme: 'file', fsPath: 'C:\\Projects\\Orders', path: '/C:/Projects/Orders',
    toString: () => 'file:///C:/Projects/Orders' };
  const iconUri = { scheme: 'file', fsPath: 'C:\\Icons\\orders.svg', path: '/C:/Icons/orders.svg' };
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><path d="M0 0 L64 64"/></svg>';
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
  const profileStorage = new Map(), drawn = [], reads = [];
  const options = { profileStorage, recentProjects: [{ folderUri, label: 'Orders' }],
    ...projectIconBrowser(png, drawn),
    fileDialogService: { async showOpenDialog(settings) {
      assert.equal(settings.filters[0].extensions[0], 'svg');
      assert.equal(settings.availableFileSystems[0], 'file');
      return [iconUri];
    } },
    fileService: { onDidFilesChange: () => ({ dispose() {} }), async readFile(uri, options) {
      reads.push([uri, options.limits.size]);
      return { value: { byteLength: Buffer.byteLength(svg), toString: () => svg } };
    } },
  };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const workbench = createWorkbench('intellij', false, 0, [], options);
  await flush();
  const recent = () => descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-recent');
  const dialog = () => descendants(workbench.root).find(element => element.className === 'rb-clone-dialog rb-home-icon-dialog');
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const menuItem = label => descendants(descendants(workbench.root)
    .find(element => element.className === 'rb-tool-window-context-menu rb-home-recent-menu'))
    .find(element => element.tag === 'button' && element.textContent === label);
  const open = () => { recent().listeners.get('contextmenu')({ clientX: 20, clientY: 20,
    preventDefault() {}, stopPropagation() {} }); menuItem('Set Custom Project Icon').click(); };
  open(); await flush();
  assert.equal(dialog().attributes.get('aria-label'), 'Set Custom Project Icon');
  button('Choose SVG…').click(); await flush(); await flush();
  assert.equal(descendants(dialog()).find(element => element.className === 'rb-home-icon-image')?.src, png,
    descendants(dialog()).find(element => element.className === 'rb-home-icon-error')?.textContent);
  assert.equal(profileStorage.has('rocketbrain.workbench.homeRecentIcons.v1'), false);
  button('Cancel').click();
  assert.equal(profileStorage.has('rocketbrain.workbench.homeRecentIcons.v1'), false);
  open(); await flush(); button('Choose SVG…').click(); await flush(); await flush();
  button('OK').click();
  assert.deepEqual(reads.map(([, limit]) => limit), [256 * 1024, 256 * 1024]);
  assert.equal(drawn.length, 2);
  assert.deepEqual(JSON.parse(profileStorage.get('rocketbrain.workbench.homeRecentIcons.v1')),
    [['|file:///C:/Projects/Orders', png]]);
  assert.equal(recent().children[0].tag, 'img');
  assert.equal(recent().children[0].src, png);
  const restored = createWorkbench('intellij', false, 0, [], options);
  await flush();
  assert.equal(descendants(restored.homeSidebar).find(element => element.className === 'rb-home-recent').children[0].src, png);
  open(); await flush(); button('Delete').click(); button('Cancel').click();
  assert.equal(recent().children[0].src, png);
  open(); await flush(); button('Delete').click(); button('OK').click();
  assert.deepEqual(JSON.parse(profileStorage.get('rocketbrain.workbench.homeRecentIcons.v1')), []);
  assert.equal(recent().children[0].tag, 'span');
});

test('IntelliJ Home rejects active or oversized SVG project icons without saving them', async () => {
  const folderUri = { scheme: 'file', fsPath: 'C:\\Projects\\Orders', path: '/C:/Projects/Orders',
    toString: () => 'file:///C:/Projects/Orders' };
  const iconUri = { scheme: 'file', path: '/C:/Icons/orders.svg' };
  const profileStorage = new Map(), drawn = [];
  let svg = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script/></svg>';
  let bytes = Buffer.byteLength(svg);
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage,
    recentProjects: [{ folderUri, label: 'Orders' }], ...projectIconBrowser(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB', drawn),
    fileDialogService: { async showOpenDialog() { return [iconUri]; } },
    fileService: { onDidFilesChange: () => ({ dispose() {} }), async readFile() {
      return { value: { byteLength: bytes, toString: () => svg } };
    } },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const recent = () => descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-recent');
  const dialog = () => descendants(workbench.root).find(element => element.className === 'rb-clone-dialog rb-home-icon-dialog');
  const button = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const open = () => { recent().listeners.get('contextmenu')({ clientX: 20, clientY: 20,
    preventDefault() {}, stopPropagation() {} });
    descendants(descendants(workbench.root).find(element => element.className === 'rb-tool-window-context-menu rb-home-recent-menu'))
      .find(element => element.textContent === 'Set Custom Project Icon').click(); };
  await flush(); open(); await flush();
  button('Choose SVG…').click(); await flush(); await flush();
  assert.equal(descendants(dialog()).find(element => element.className === 'rb-home-icon-error').textContent,
    'Choose a static SVG icon smaller than 256 KB.');
  assert.equal(drawn.length, 0);
  button('Cancel').click();
  svg = '<svg xmlns="http://www.w3.org/2000/svg"/>'; bytes = 256 * 1024 + 1;
  open(); await flush(); button('Choose SVG…').click(); await flush(); await flush();
  assert.equal(descendants(dialog()).find(element => element.className === 'rb-home-icon-error').textContent,
    'Choose a static SVG icon smaller than 256 KB.');
  button('OK').click();
  assert.deepEqual(JSON.parse(profileStorage.get('rocketbrain.workbench.homeRecentIcons.v1')), []);
  assert.equal(drawn.length, 0);
});

test('IntelliJ Home groups recent projects from their context menu and opens every group member in a new window', async () => {
  const uri = name => ({ scheme: 'file', fsPath: `C:\\Projects\\${name}`, path: `/C:/Projects/${name}`,
    toString: () => `file:///C:/Projects/${name}` });
  const first = uri('Orders'), second = uri('Billing'), third = uri('Inventory');
  const profileStorage = new Map();
  const opened = [];
  const options = { profileStorage, recentProjects: [
    { folderUri: first, label: 'Orders' }, { folderUri: second, label: 'Billing' },
    { folderUri: third, label: 'Inventory' }],
    externalCommands: { 'rocketbrain.java.openProject': argument => { opened.push(argument); return { status: 'opened' }; } } };
  const workbench = createWorkbench('intellij', false, 0, [], options);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const project = label => descendants(workbench.homeSidebar)
    .find(element => element.className === 'rb-home-recent-name' && element.textContent === label)?.parentElement;
  const menuButton = label => descendants(descendants(workbench.root)
    .find(element => element.className === 'rb-tool-window-context-menu rb-home-recent-menu'))
    .find(element => element.tag === 'button' && element.textContent === label);
  const context = label => project(label).listeners.get('contextmenu')({ clientX: 300, clientY: 240,
    preventDefault() {}, stopPropagation() {} });
  await flush();
  context('Orders');
  menuButton('New Project Group').click(); await flush();
  const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog rb-home-group-dialog');
  assert.equal(dialog.attributes.get('aria-label'), 'Create New Project Group');
  const name = dialog.querySelector('.rb-home-group-name');
  name.value = 'Services';
  descendants(dialog).find(element => element.tag === 'button' && element.textContent === 'OK').click();
  assert.equal(descendants(workbench.root).some(element => element.className === 'rb-clone-dialog rb-home-group-dialog'), false);
  assert.equal(descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-group').attributes.get('aria-label'), 'Services');
  context('Orders');
  assert.equal(menuButton('Move to Group'), undefined, 'a group member has no empty destination submenu');
  context('Billing');
  menuButton('Move to Group').click(); await flush();
  menuButton('Services').click(); await flush();
  const saved = JSON.parse(profileStorage.get('rocketbrain.workbench.homeRecentGroups.v1'));
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0].projectKeys, ['|file:///C:/Projects/Orders', '|file:///C:/Projects/Billing']);
  assert.equal(descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-group-members').children.length, 2);
  descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-group-more')
    .listeners.get('click')({ clientX: 350, clientY: 220 });
  menuButton('All Projects in Group').click();
  await flush(); await flush();
  assert.deepEqual(opened.map(value => [value.uri.fsPath, value.openInNewWindow]), [
    [first.fsPath, true], [second.fsPath, true] ]);
  const restored = createWorkbench('intellij', false, 0, [], options);
  await flush();
  assert.equal(descendants(restored.homeSidebar).find(element => element.className === 'rb-home-group-members').children.length, 2);
  const search = descendants(restored.homeSidebar).find(element => element.className === 'rb-home-search');
  search.value = 'Services'; search.listeners.get('input')();
  assert.equal(descendants(restored.homeSidebar).find(element => element.className === 'rb-home-group-members').children.length, 2,
    'Searching a group name shows all its recent members');
  search.value = 'Billing'; search.listeners.get('input')();
  assert.equal(descendants(restored.homeSidebar).find(element => element.className === 'rb-home-group-members').children.length, 1);
});

test('IntelliJ Home group cancellation and ungroup leave recent project history intact', async () => {
  const folderUri = { scheme: 'file', fsPath: 'C:\\Projects\\Orders', path: '/C:/Projects/Orders',
    toString: () => 'file:///C:/Projects/Orders' };
  const profileStorage = new Map();
  let entries = [{ folderUri, label: 'Orders' }];
  const workbench = createWorkbench('intellij', false, 0, [], {
    profileStorage, workspacesService: {
      onDidChangeRecentlyOpened: () => ({ dispose() {} }),
      getRecentlyOpened: async () => ({ workspaces: entries, files: [] }),
      removeRecentlyOpened: async uris => { entries = entries.filter(entry => !uris.includes(entry.folderUri)); },
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await flush();
  const recent = () => descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-recent');
  const context = () => recent().listeners.get('contextmenu')({ clientX: 50, clientY: 75,
    preventDefault() {}, stopPropagation() {} });
  const item = label => descendants(descendants(workbench.root)
    .find(element => element.className === 'rb-tool-window-context-menu rb-home-recent-menu'))
    .find(element => element.tag === 'button' && element.textContent === label);
  context(); item('New Project Group').click(); await flush();
  let dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog rb-home-group-dialog');
  assert.equal(workbench.root.ownerDocument.activeElement, dialog.querySelector('.rb-home-group-name'));
  dialog.querySelector('.rb-home-group-name').value = 'Team';
  descendants(dialog).find(element => element.textContent === 'Cancel').click();
  assert.equal(profileStorage.has('rocketbrain.workbench.homeRecentGroups.v1'), false);
  assert.equal(workbench.root.ownerDocument.activeElement,
    descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-search'));
  context(); item('New Project Group').click(); await flush();
  dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog rb-home-group-dialog');
  dialog.querySelector('.rb-home-group-name').value = 'Team';
  descendants(dialog).find(element => element.textContent === 'OK').click();
  assert.equal(descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-group').attributes.get('aria-label'), 'Team');
  descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-group-more')
    .listeners.get('click')({ clientX: 350, clientY: 220 });
  item('Ungroup Projects').click(); await flush();
  assert.equal(descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-group'), undefined);
  assert.equal(recent().querySelector('.rb-home-recent-name').textContent, 'Orders');
  assert.deepEqual(JSON.parse(profileStorage.get('rocketbrain.workbench.homeRecentGroups.v1')), []);
  context();
  workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {} });
  assert.equal(workbench.root.ownerDocument.activeElement, recent());
  context(); item('Remove from Recent Projects').click(); await flush(); await flush();
  assert.deepEqual(entries, []);
  assert.equal(recent(), undefined);
  const another = createWorkbench('intellij', false, 0, [], {
    recentProjects: [{ folderUri, label: 'Orders' }] });
  await flush();
  descendants(another.homeSidebar).find(element => element.className === 'rb-home-recent')
    .listeners.get('contextmenu')({ clientX: 50, clientY: 75, preventDefault() {}, stopPropagation() {} });
  descendants(descendants(another.root).find(element =>
    element.className === 'rb-tool-window-context-menu rb-home-recent-menu'))
    .find(element => element.textContent === 'New Project Group').click();
  await flush();
  assert.ok(descendants(another.root).some(element => element.className === 'rb-clone-dialog rb-home-group-dialog'));
  another.dispose();
  assert.equal(descendants(another.root).some(element => element.className === 'rb-clone-dialog rb-home-group-dialog'), false);
});

test('IntelliJ Home retains grouped recent projects past the first 50 and restores over 100 members', async () => {
  const recentProjects = Array.from({ length: 101 }, (_, index) => {
    const name = `Project${index + 1}`;
    const folderUri = { scheme: 'file', fsPath: `C:\\Projects\\${name}`, path: `/C:/Projects/${name}`,
      toString: () => `file:///C:/Projects/${name}` };
    return { folderUri, label: name };
  });
  const profileStorage = new Map([['rocketbrain.workbench.homeRecentGroups.v1', JSON.stringify([{
    name: 'Services', expanded: true,
    projectKeys: recentProjects.map(entry => `|${entry.folderUri.toString()}`),
  }])]]);
  const opened = [];
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, recentProjects,
    externalCommands: { 'rocketbrain.java.openProject': argument => { opened.push(argument); return { status: 'opened' }; } } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await flush();
  assert.equal(descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-group-members').children.length, 101);
  descendants(workbench.homeSidebar).find(element => element.className === 'rb-home-group-more')
    .listeners.get('click')({ clientX: 350, clientY: 220 });
  descendants(descendants(workbench.root).find(element =>
    element.className === 'rb-tool-window-context-menu rb-home-recent-menu'))
    .find(element => element.textContent === 'All Projects in Group').click();
  for (let index = 0; index < 3; index++) await flush();
  assert.equal(opened.length, 101);
  assert.equal(opened.at(-1).uri.fsPath, recentProjects.at(-1).folderUri.fsPath);
  assert.ok(opened.every(argument => argument.openInNewWindow === true));
});

test('empty Java Home quick actions open Markdown, file, terminal, Plugins, and Theme routes', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  for (const [label, eventType, command] of [
    ['New Markdown File', 'open-editor', null],
    ['Open File', 'command', 'workbench.action.files.openFile'],
    ['Open Terminal', 'command', 'workbench.action.terminal.new'],
    ['Plugins', 'command', 'rocketbrain.desktop.settingsDialog'],
    ['Theme', 'command', 'workbench.action.selectTheme'],
  ]) {
    const workbench = createWorkbench('intellij', false, 0);
    const action = descendants(workbench.homeEditor).concat(descendants(workbench.homeSidebar))
      .find(element => element.attributes.get('aria-label') === label);
    assert.ok(action, `${label} appears on Home`);
    action.click();
    await flush();
    const event = workbench.events.find(item => item[0] === eventType &&
      (command === null || item[1] === command));
    assert.ok(event, `${label} opens its route`);
    if (label === 'New Markdown File') {
      assert.equal(event[1]?.languageId, 'markdown');
      assert.equal(event[1]?.options?.pinned, true);
    }
    if (label === 'Plugins') assert.equal(event[2]?.page, 'plugins');
  }
});

test('New Project uses the Home and File routes and creates a reviewed Java project before opening it', async () => {
  const calls = [];
  const trust = [];
  const target = 'C:\\Projects\\Ledger';
  const workbench = createWorkbench('intellij', false, 0, [], {
    picks: ['Project'],
    externalCommands: {
      'rocketbrain.java.newProject.defaults': () => ({ parent: 'C:\\Projects', jdkHome: 'C:\\JDK' }),
      'rocketbrain.java.newProject.review': request => {
        calls.push(['review', request]); return { status: 'ready', reviewId: 'current-review' };
      },
      'rocketbrain.java.newProject.create': payload => {
        calls.push(['create', payload]); return { status: 'created', location: target };
      },
      'rocketbrain.java.newProject.status': () => ({ phase: 'writing', file: 'pom.xml' }),
      'rocketbrain.java.newProject.open': request => {
        calls.push(['open', request]); return { status: 'opening' };
      },
    },
    trustService: {
      async setUrisTrust(uris, trusted) { trust.push(['set', uris[0].fsPath, trusted]); },
      async getUriTrustInfo(uri) { trust.push(['check', uri.fsPath]); return { uri, trusted: true }; },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const homeNew = descendants(workbench.homeSidebar).find(element => element.attributes.get('aria-label') === 'New');
  homeNew.click();
  await flush();
  await flush();
  const dialog = descendants(workbench.root).find(element => element.attributes.get('aria-label') === 'New Project');
  assert.ok(dialog, 'Home New > Project opens the native wizard');
  assert.equal(dialog.attributes.get('aria-modal'), 'true');
  const input = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
  const click = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label).click();
  assert.ok(descendants(dialog).some(element => element.textContent === 'Java'));
  assert.ok(descendants(dialog).some(element => element.textContent === 'Kotlin'));
  assert.ok(descendants(dialog).some(element => element.textContent === 'Empty Project'));
  input('Name').value = 'Ledger'; input('Name').listeners.get('input')();
  input('Build system').value = 'maven'; input('Build system').listeners.get('change')();
  await flush();
  click('Create');
  await flush();
  await flush();
  assert.deepEqual(calls.map(call => call[0]), ['review', 'create']);
  assert.equal(calls[0][1].location, target);
  assert.equal(calls[0][1].jdkHome, 'C:\\JDK');
  assert.equal(calls[0][1].buildSystem, 'maven');
  assert.equal(calls[1][1].reviewId, 'current-review');
  assert.deepEqual(trust, [], 'creation does not grant trust implicitly');
  click('Trust Project');
  await flush();
  await flush();
  assert.deepEqual(trust, [['set', target, true], ['check', target]]);
  assert.equal(calls.at(-1)[0], 'open');
  assert.equal(calls.at(-1)[1].safeMode, false);
  assert.ok(workbench.menus.some(row => row.id === 'file' &&
    row.item.command?.id === 'rocketbrain.desktop.newProjectDialog'));
  assert.ok(workbench.menus.some(row => row.id?.id === 'RocketbrainFileNewMenu' &&
    row.item.command?.id === 'rocketbrain.desktop.newProjectDialog'));
});

test('File New Projects Setup saves and removes a local project template with Cancel preserving storage', async () => {
  const calls = [], templates = [];
  const sourcePath = 'C:\\Projects\\Source';
  const workbench = createWorkbench('intellij', false, 1, [], {
    workspaceFolders: [{uri: {scheme: 'file', path: '/C:/Projects/Source', fsPath: sourcePath}, name: 'Source'}],
    externalCommands: {
      'rocketbrain.java.projectTemplates.save': input => {
        calls.push(['save', input]); templates.push({id: 'template-1', name: input.name, description: input.description});
        return {status: 'saved'};
      },
      'rocketbrain.java.projectTemplates.list': () => templates,
      'rocketbrain.java.projectTemplates.delete': id => {
        calls.push(['delete', id]); templates.splice(templates.findIndex(item => item.id === id), 1);
        return {status: 'deleted'};
      },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = label => descendants(workbench.root).find(element => element.attributes.get('aria-label') === label);
  const field = (container, label) => descendants(container).find(element => element.attributes.get('aria-label') === label);
  const button = (container, label) => descendants(container).find(element => element.tag === 'button' && element.textContent === label);
  assert.ok(workbench.menus.some(row => row.id?.id === 'RocketbrainFileNewProjectsSetupMenu' &&
    row.item.command?.id === 'rocketbrain.desktop.saveProjectTemplateDialog'));
  assert.ok(workbench.menus.some(row => row.id?.id === 'RocketbrainFileNewProjectsSetupMenu' &&
    row.item.command?.id === 'rocketbrain.desktop.manageProjectTemplatesDialog'));
  await workbench.commands.executeCommand('rocketbrain.desktop.saveProjectTemplateDialog');
  let save = dialog('Save Project as Template');
  field(save, 'Template name').value = 'Starter'; field(save, 'Template description').value = 'Java setup';
  button(save, 'Cancel').click();
  assert.deepEqual(calls, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.saveProjectTemplateDialog');
  save = dialog('Save Project as Template');
  field(save, 'Template name').value = 'Starter'; field(save, 'Template description').value = 'Java setup';
  button(save, 'Save').click(); await flush(); await flush();
  assert.equal(dialog('Save Project as Template'), undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])),
    ['save', {sourceRoot: sourcePath, name: 'Starter', description: 'Java setup'}]);
  await workbench.commands.executeCommand('rocketbrain.desktop.manageProjectTemplatesDialog');
  await flush(); await flush();
  const manage = dialog('Manage Project Templates');
  assert.ok(button(manage, 'Starter'));
  button(manage, 'Remove').click(); await flush(); await flush();
  assert.deepEqual(calls[1], ['delete', 'template-1']);
  assert.ok(descendants(manage).some(element => element.textContent === 'No saved project templates.'));
  button(manage, 'Close').click();
  assert.equal(dialog('Manage Project Templates'), undefined);
});

test('Save Project as Template Cancel aborts an in-progress save', async () => {
  const calls = [];
  let finishSave;
  const pendingSave = new Promise(resolve => {finishSave = resolve;});
  const workbench = createWorkbench('intellij', false, 1, [], {
    workspaceFolders: [{uri: {scheme: 'file', fsPath: 'C:\\Projects\\Source', path: '/C:/Projects/Source'}, name: 'Source'}],
    externalCommands: {
      'rocketbrain.java.projectTemplates.save': () => {calls.push('save'); return pendingSave;},
      'rocketbrain.java.projectTemplates.cancelSave': () => {
        calls.push('cancel'); finishSave({status: 'cancelled'}); return {status: 'cancel-requested'};
      },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(element => element.attributes.get('aria-label') === 'Save Project as Template');
  const button = (container, label) => descendants(container).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.saveProjectTemplateDialog');
  const save = dialog();
  button(save, 'Save').click(); await flush();
  assert.deepEqual(calls, ['save']);
  button(save, 'Cancel').click(); await flush(); await flush();
  assert.deepEqual(calls, ['save', 'cancel']);
  assert.equal(dialog(), undefined);
});

test('New Project lists saved Templates and reviews a selected template before creating and opening it', async () => {
  const calls = [], target = 'C:\\Projects\\StarterApp';
  const workbench = createWorkbench('intellij', false, 0, [], {
    externalCommands: {
      'rocketbrain.java.projectTemplates.list': () => [{id: 'template-1', name: 'Starter', description: 'Java setup'}],
      'rocketbrain.java.newProject.defaults': () => ({parent: 'C:\\Projects', jdkHome: 'C:\\JDK'}),
      'rocketbrain.java.newProject.review': input => {calls.push(['review', input]); return {status: 'ready', reviewId: 'template-review'};},
      'rocketbrain.java.newProject.create': input => {calls.push(['create', input]); return {status: 'created', location: target};},
      'rocketbrain.java.newProject.status': () => ({phase: 'writing', file: 'pom.xml'}),
      'rocketbrain.java.newProject.open': input => {calls.push(['open', input]); return {status: 'opening'};},
    },
    trustService: {
      async setUrisTrust() {},
      async getUriTrustInfo(uri) {return {uri, trusted: true};},
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.newProjectDialog');
  await flush(); await flush();
  const dialog = descendants(workbench.root).find(element => element.attributes.get('aria-label') === 'New Project');
  const button = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  assert.ok(descendants(dialog).some(element => element.textContent === 'Templates'));
  button('Starter').click();
  const name = descendants(dialog).find(element => element.attributes.get('aria-label') === 'Name');
  name.value = 'StarterApp'; name.listeners.get('input')();
  assert.equal(descendants(dialog).some(element => element.attributes.get('aria-label') === 'JDK'), false);
  button('Create').click(); await flush(); await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), ['review', {kind: 'template', templateId: 'template-1',
    name: 'StarterApp', location: target}]);
  assert.equal(calls[1][1].reviewId, 'template-review');
  button('Trust Project').click(); await flush(); await flush();
  assert.equal(calls.at(-1)[0], 'open');
  assert.equal(calls.at(-1)[1].path, target);
});

test('New Project cancellation stops creation and does not open or trust a project', async () => {
  let finishCreation;
  const gate = new Promise(resolve => { finishCreation = resolve; });
  const workbench = createWorkbench('intellij', false, 0, [], {
    externalCommands: {
      'rocketbrain.java.newProject.defaults': () => ({ parent: 'C:\\Projects', jdkHome: 'C:\\JDK' }),
      'rocketbrain.java.newProject.review': () => ({ status: 'ready', reviewId: 'review' }),
      'rocketbrain.java.newProject.create': () => gate,
      'rocketbrain.java.newProject.status': () => ({ phase: 'writing', file: 'pom.xml' }),
      'rocketbrain.java.newProject.cancel': () => {
        finishCreation({ status: 'cancelled' }); return { status: 'cancel-requested' };
      },
      'rocketbrain.java.newProject.open': () => assert.fail('A cancelled project must not open'),
    }
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.newProjectDialog');
  await flush();
  const dialog = descendants(workbench.root).find(element => element.attributes.get('aria-label') === 'New Project');
  const click = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label).click();
  click('Create');
  await flush();
  click('Cancel');
  await flush();
  await flush();
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.java.newProject.cancel'));
  assert.equal(workbench.events.some(event => event[1] === 'rocketbrain.java.newProject.open'), false);
  assert.ok(descendants(dialog).some(element => element.textContent === 'Project creation cancelled.'));
});

test('File New Project routes to the Database project creator in DataGrip mode', async () => {
  const workbench = createWorkbench('datagrip');
  await workbench.commands.executeCommand('rocketbrain.desktop.newProjectDialog');
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.db.project.new'));
  assert.equal(workbench.root.children.some(child => child.className === 'rb-clone-backdrop'), false);
});

test('DataGrip Clone leaves the current project untouched on No and opens a new DataGrip window on Yes', async () => {
  const noted = [], opened = [], trust = [];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    externalCommands: {
      'rocketbrain.cloneStatus': () => ({ status: 'running' }),
      'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination: 'C:\\Projects\\sql-repo' }),
      'rocketbrain.db.project.noteClonedDirectory': request => {
        noted.push(request); return { status: 'noted' };
      },
      'rocketbrain.openClonedProject': request => {
        opened.push(request); return { status: request.placement === 'attach' ? 'attached' : 'opening',
          model: 'datagrip', safeMode: request.safeMode };
      },
    },
    trustService: {
      async setUrisTrust(uris, trusted) { trust.push(['set', uris[0].fsPath, trusted]); },
      async getUriTrustInfo(uri) { trust.push(['check', uri.fsPath]); return { uri, trusted: true }; },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const homeButtons = descendants(workbench.databaseHomeEditor).filter(element => element.tag === 'button')
    .map(element => element.attributes.get('aria-label'));
  assert.equal(homeButtons.includes('Clone Repository'), false, 'the observed Database Home has no Clone button');
  const menu = workbench.menus.find(row => row.id?.id === 'RocketbrainVcsMenu' &&
    row.item.command?.id === 'rocketbrain.desktop.cloneRepositoryDialog');
  assert.ok(menu, 'the observed VCS menu owns the Clone entry');
  async function clone() {
    await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
    await flush();
    const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
    const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
    const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
    field('URL').value = 'https://example.invalid/sql-repo.git'; field('URL').listeners.get('input')();
    field('Clone into').value = 'C:\\Projects\\sql-repo'; field('Clone into').listeners.get('input')();
    action('Clone').click(); await flush(); await flush();
    assert.ok(action('Yes'));
    return { dialog, action };
  }
  const first = await clone();
  first.action('No').click();
  assert.equal(descendants(workbench.root).includes(first.dialog), false);
  assert.equal(noted.length, 1);
  assert.deepEqual(opened, []);
  assert.deepEqual(trust, []);
  const declinedTrust = await clone();
  declinedTrust.action('Yes').click();
  declinedTrust.action("Don't Open").click();
  assert.equal(descendants(workbench.root).includes(declinedTrust.dialog), false);
  assert.deepEqual(opened, []);
  assert.deepEqual(trust, []);
  const second = await clone();
  second.action('Yes').click();
  second.action('Trust Project').click();
  second.action('New Window').click();
  await flush(); await flush();
  assert.deepEqual(trust, [['set', 'C:\\Projects\\sql-repo', true],
    ['check', 'C:\\Projects\\sql-repo']]);
  assert.equal(opened.length, 1);
  assert.equal(opened[0].productMode, 'datagrip');
  assert.equal(opened[0].openInNewWindow, true);
  assert.equal(opened[0].safeMode, false);
  assert.equal(workbench.events.some(event => event[1] === 'rocketbrain.java.openProject'), false);
  const attachedClone = await clone();
  attachedClone.action('Yes').click();
  attachedClone.action('Trust Project').click();
  assert.ok(attachedClone.action('Attach'));
  attachedClone.action('Attach').click();
  await flush(); await flush();
  assert.equal(opened.length, 2);
  assert.equal(opened[1].placement, 'attach');
  assert.equal(opened[1].openInNewWindow, false);
  assert.equal(opened[1].productMode, 'datagrip');
  assert.equal(descendants(workbench.root).includes(attachedClone.dialog), false);
  assert.ok(workbench.events.some(event => event[0] === 'info' &&
    /directory attached to the current DataGrip project/.test(event[1])));
});

test('Clone follows each mode\'s configured project window policy after trust', async () => {
  for (const [mode, setting, policy, expectedNewWindow] of [
    ['intellij', 'rocketbrain.java.openProjectIn', 'newWindow', true],
    ['datagrip', 'rocketbrain.datagrip.openProjectIn', 'thisWindow', false],
  ]) {
    const opened = [];
    const destination = 'C:\\Projects\\sample';
    const workbench = createWorkbench(mode, false, 1, [], {
      configurationService: {
        keys: () => ({ default: [] }), inspect: () => ({}),
        getValue: key => key === setting ? policy : undefined,
      },
      externalCommands: {
        'rocketbrain.cloneStatus': () => ({ status: 'running' }),
        'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination }),
        'rocketbrain.db.project.noteClonedDirectory': () => ({ status: 'noted' }),
        'rocketbrain.openClonedProject': request => {
          opened.push(request); return { status: 'opening', model: mode === 'datagrip' ? 'datagrip' : 'java' };
        },
      },
      trustService: {
        async setUrisTrust() {},
        async getUriTrustInfo(uri) { return { uri, trusted: true }; },
      },
    });
    await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
    await flush();
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
    const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
    const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
    field('URL').value = 'https://example.invalid/sample.git'; field('URL').listeners.get('input')();
    field('Clone into').value = destination; field('Clone into').listeners.get('input')();
    action('Clone').click(); await flush(); await flush();
    action('Yes').click();
    action('Trust Project').click(); await flush(); await flush();
    assert.equal(action('New Window'), undefined, `${mode} ${policy} must not ask again`);
    assert.equal(opened.length, 1);
    assert.equal(opened[0].openInNewWindow, expectedNewWindow);
    assert.equal(opened[0].productMode, mode);
  }
});

test('DataGrip Clone offers Attach for the zero-folder default project and waits for its kind', async () => {
  for (const kind of ['default', 'none']) {
    let releaseKind;
    const pendingKind = new Promise(resolve => { releaseKind = resolve; });
    const opened = [], destination = 'C:\\Projects\\sample';
    const workbench = createWorkbench('datagrip', false, 0, [], {
      configurationService: {
        keys: () => ({ default: [] }), inspect: () => ({}),
        getValue: key => key === 'rocketbrain.datagrip.openProjectIn' ? 'newWindow' : undefined,
      },
      externalCommands: {
        'rocketbrain.cloneStatus': () => ({ status: 'running' }),
        'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination }),
        'rocketbrain.db.project.noteClonedDirectory': () => ({ status: 'noted' }),
        'rocketbrain.db.project.currentKind': () => pendingKind,
        'rocketbrain.openClonedProject': request => {
          opened.push(request); return { status: request.placement === 'attach' ? 'attached' : 'opening',
            model: 'datagrip' };
        },
      },
      trustService: {
        async setUrisTrust() {},
        async getUriTrustInfo(uri) { return { uri, trusted: true }; },
      },
    });
    await workbench.commands.executeCommand('rocketbrain.desktop.cloneRepositoryDialog');
    await flush();
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const dialog = descendants(workbench.root).find(element => element.className === 'rb-clone-dialog');
    const field = label => descendants(dialog).find(element => element.attributes.get('aria-label') === label);
    const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
    field('URL').value = 'https://example.invalid/sample.git'; field('URL').listeners.get('input')();
    field('Clone into').value = destination; field('Clone into').listeners.get('input')();
    action('Clone').click(); await flush(); await flush();
    action('Yes').click();
    action('Trust Project').click(); await flush();
    assert.equal(opened.length, 0, 'no folder changes while project kind is pending');
    releaseKind({ status: 'listed', projectKind: kind });
    await flush(); await flush();
    if (kind === 'default') {
      assert.ok(action('Attach'), 'virtual default project can receive a cloned folder');
      assert.equal(opened.length, 0, 'the choice remains explicit');
      action('Attach').click(); await flush(); await flush();
      assert.equal(opened[0].placement, 'attach');
    } else {
      assert.equal(action('Attach'), undefined);
      assert.equal(opened[0].placement, undefined);
    }
    assert.equal(opened.length, 1);
    assert.equal(opened[0].openInNewWindow, false);
    assert.equal(opened[0].productMode, 'datagrip');
    assert.equal(workbench.events.some(event => event[1] === 'vscode.openFolder'), false);
  }
});

test('DataGrip Settings stages a Git Directory Mapping until Apply', async () => {
  let mapped = false;
  const applied = [];
  const root = 'C:\\Projects\\sql-repo';
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.project.directoryMappings': () => ({ status: 'listed', gitAvailable: true,
      revision: mapped ? 'rev2' : 'rev1', mappings: [{ path: root, directory: root, vcs: mapped ? 'Git' : '' }] }),
    'rocketbrain.db.project.applyDirectoryMappings': request => {
      applied.push(request); mapped = request.mappings.some(row => row.directory === root && row.vcs === 'Git');
      return { status: 'applied' };
    },
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'version-control' });
  await flush(); await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = descendants(workbench.root).find(element => element.attributes.get('aria-label') === 'Settings');
  assert.ok(dialog);
  const text = () => descendants(dialog).map(element => element.textContent);
  assert.ok(text().includes('Version Control › Directory Mappings'));
  assert.ok(text().includes('None'));
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  action('Add…').click();
  const editor = descendants(dialog).find(element => element.attributes.get('aria-label') === 'Add VCS Directory Mapping');
  assert.ok(editor);
  descendants(editor).find(element => element.tag === 'button' && element.textContent === 'OK').click();
  await flush(); await flush();
  assert.ok(text().includes('Git'));
  assert.equal(applied.length, 0);
  action('Apply').click(); await flush(); await flush();
  assert.equal(applied.length, 1);
  assert.equal(applied[0].revision, 'rev1');
  assert.equal(mapped, true);
});

test('DataGrip Scopes Settings stages local names and patterns until Apply', async () => {
  let revision = 0, scopes = [];
  const saves = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.fileScopesState': () => ({ revision, scopes }),
    'rocketbrain.db.saveFileScopes': (next, expectedRevision) => {
      assert.equal(expectedRevision, revision);
      saves.push(next.map(row => ({ ...row })));
      scopes = next.map(row => ({ ...row })); revision++;
      return { revision, scopes };
    },
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const child = () => workbench.root.querySelector('.rb-todo-child-backdrop')?.children[0];
  const button = (container, label) => descendants(container).find(element =>
    element.tag === 'button' && element.textContent === label);
  const field = (container, label) => descendants(container).find(element =>
    element.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-scopes' });
  await flush(); await flush();
  assert.ok(descendants(dialog()).some(element => element.textContent === 'Appearance & Behavior › Scopes'));
  button(dialog(), 'Add Scope').click();
  field(child(), 'Scope name').value = 'SQL Review';
  button(child(), 'Cancel').click();
  assert.equal(button(dialog(), 'Apply').disabled, true, 'child Cancel does not edit scopes');
  button(dialog(), 'Add Scope').click();
  field(child(), 'Scope name').value = 'SQL Review';
  button(child(), 'OK').click();
  assert.equal(button(dialog(), 'Apply').disabled, false);
  field(dialog(), 'Pattern').value = 'file:src//*&&!file:src/private//*';
  field(dialog(), 'Pattern').listeners.get('input')();
  assert.equal(scopes.length, 0, 'settings edits remain staged');
  button(dialog(), 'Apply').click(); await flush(); await flush();
  assert.equal(saves.length, 1);
  assert.equal(scopes[0].name, 'SQL Review');
  assert.equal(scopes[0].pattern, 'file:src//*&&!file:src/private//*');
  assert.equal(button(dialog(), 'Apply').disabled, true);
  field(dialog(), 'Name').value = 'Unsaved Name';
  field(dialog(), 'Name').listeners.get('input')();
  button(dialog(), 'Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-scopes' });
  await flush(); await flush();
  assert.equal(field(dialog(), 'Name').value, 'SQL Review');
  button(dialog(), 'Remove Scope').click();
  assert.equal(scopes.length, 1, 'removal stays staged');
  button(dialog(), 'Apply').click(); await flush(); await flush();
  assert.deepEqual(scopes, []);
  button(dialog(), 'Cancel').click();
});

test('DataGrip Scopes Settings keeps an unsaved draft when project storage rejects Apply', async () => {
  let failOnce = true, stored = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.fileScopesState': () => ({ revision: 0, scopes: stored }),
    'rocketbrain.db.saveFileScopes': next => {
      if (failOnce) { failOnce = false; throw Error('project storage failed'); }
      stored = next.map(row => ({ ...row }));
      return { revision: 1, scopes: stored };
    },
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const child = () => workbench.root.querySelector('.rb-todo-child-backdrop')?.children[0];
  const button = (container, label) => descendants(container).find(element =>
    element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-scopes' });
  await flush(); await flush();
  button(dialog(), 'Add Scope').click();
  descendants(child()).find(element => element.attributes.get('aria-label') === 'Scope name').value = 'Review';
  button(child(), 'OK').click();
  button(dialog(), 'Apply').click(); await flush(); await flush();
  assert.deepEqual(stored, []);
  assert.equal(button(dialog(), 'Apply').disabled, false);
  assert.ok(descendants(dialog()).some(element => element.textContent?.includes('project storage failed')));
  button(dialog(), 'Apply').click(); await flush(); await flush();
  assert.equal(stored[0].name, 'Review');
  assert.equal(button(dialog(), 'Apply').disabled, true);
  button(dialog(), 'Cancel').click();
});

test('DataGrip TODO Settings keeps pattern and filter child edits staged until Apply', async () => {
  const defaults = [
    { id: 'todo', pattern: '\\bTODO\\b.*', icon: 'tasklist', caseSensitive: false },
    { id: 'fixme', pattern: '\\bFIXME\\b.*', icon: 'warning', caseSensitive: false },
  ];
  const values = new Map([
    ['rocketbrain.database.todoPatterns', defaults],
    ['rocketbrain.database.todoFilters', []],
    ['rocketbrain.database.todoMultiline', true],
  ]);
  const writes = [];
  const configurationService = {
    keys: () => ({ default: [...values.keys()] }),
    getValue: key => values.get(key),
    inspect: key => ({ defaultValue: values.get(key), userValue: values.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); values.set(key, value); },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const child = () => workbench.root.querySelector('.rb-todo-child-backdrop')?.children[0];
  const button = (container, label) => descendants(container).find(element =>
    element.tag === 'button' && element.textContent === label);
  const field = (container, label) => descendants(container).find(element =>
    element.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'todo' });
  assert.ok(descendants(dialog()).some(element => element.textContent === 'Editor › TODO'));
  button(dialog(), 'Add').click();
  field(child(), 'Pattern').value = '\\bOPTIMIZE\\b.*';
  button(child(), 'Cancel').click();
  assert.equal(button(dialog(), 'Apply').disabled, true, 'child Cancel leaves no draft');
  button(dialog(), 'Add').click();
  field(child(), 'Pattern').value = '\\bOPTIMIZE\\b.*';
  field(child(), 'Icon').value = 'star';
  field(child(), 'Case sensitive').checked = true;
  button(child(), 'OK').click();
  assert.equal(button(dialog(), 'Apply').disabled, false);
  const sections = descendants(dialog()).filter(element => element.className === 'rb-todo-settings-section');
  button(sections[1], 'Add').click();
  field(child(), 'Name').value = 'Optimization';
  field(child(), '\\bOPTIMIZE\\b.*').checked = true;
  field(child(), '\\bOPTIMIZE\\b.*').listeners.get('change')();
  button(child(), 'OK').click();
  assert.equal(writes.length, 0);
  button(dialog(), 'Apply').click(); await flush();
  assert.deepEqual(writes.map(row => row[0]),
    ['rocketbrain.database.todoPatterns', 'rocketbrain.database.todoFilters']);
  assert.equal(values.get('rocketbrain.database.todoPatterns')[2].caseSensitive, true);
  assert.deepEqual(JSON.parse(JSON.stringify(values.get('rocketbrain.database.todoFilters'))),
    [{ name: 'Optimization', patterns: [values.get('rocketbrain.database.todoPatterns')[2].id] }]);
  button(dialog(), 'Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'todo' });
  assert.ok(descendants(dialog()).some(element => element.textContent?.includes('Optimization')));
  button(dialog(), 'Cancel').click();
});

test('DataGrip TODO Settings restores both user settings after a partial filter write', async () => {
  const defaults = [
    { id: 'todo', pattern: '\\bTODO\\b.*', icon: 'tasklist', caseSensitive: false },
    { id: 'fixme', pattern: '\\bFIXME\\b.*', icon: 'warning', caseSensitive: false },
  ];
  const originalFilters = [{ name: 'Fixes', patterns: ['fixme'] }];
  const values = new Map([
    ['rocketbrain.database.todoPatterns', defaults],
    ['rocketbrain.database.todoFilters', originalFilters],
    ['rocketbrain.database.todoMultiline', true],
  ]);
  const writes = [];
  let failFilterOnce = true;
  const configurationService = {
    keys: () => ({ default: [...values.keys()] }),
    getValue: key => values.get(key),
    inspect: key => ({ defaultValue: values.get(key), userValue: values.get(key) }),
    async updateValue(key, value) {
      writes.push(key);
      values.set(key, value);
      if (key === 'rocketbrain.database.todoFilters' && failFilterOnce) {
        failFilterOnce = false;
        throw new Error('simulated write failure after mutation');
      }
    },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const child = () => workbench.root.querySelector('.rb-todo-child-backdrop')?.children[0];
  const button = (container, label) => descendants(container).find(element =>
    element.tag === 'button' && element.textContent === label);
  const field = (container, label) => descendants(container).find(element =>
    element.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'todo' });
  button(dialog(), 'Add').click();
  field(child(), 'Pattern').value = '\\bOPTIMIZE\\b.*';
  button(child(), 'OK').click();
  button(dialog(), 'Apply').click(); await flush(); await flush();
  assert.deepEqual(writes, [
    'rocketbrain.database.todoPatterns', 'rocketbrain.database.todoFilters',
    'rocketbrain.database.todoFilters', 'rocketbrain.database.todoPatterns',
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(values.get('rocketbrain.database.todoPatterns'))), defaults);
  assert.deepEqual(JSON.parse(JSON.stringify(values.get('rocketbrain.database.todoFilters'))), originalFilters);
  assert.equal(button(dialog(), 'Apply').disabled, false, 'failed change remains available for retry');
  assert.ok(descendants(dialog()).some(element =>
    element.textContent?.includes('Previous settings restored.')));
  button(dialog(), 'Apply').click(); await flush(); await flush();
  assert.equal(values.get('rocketbrain.database.todoPatterns').length, 3);
  button(dialog(), 'Cancel').click();
});

test('DataGrip TODO button opens the bottom panel and appears in View Tool Windows', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  const todo = workbench.button('TODO');
  assert.ok(todo);
  todo.click(); await flush();
  assert.ok(workbench.events.some(event => event[0] === 'open-container' &&
    event[1] === 'workbench.view.extension.rocketbrain-db-todo'));
  assert.ok(workbench.menus.some(entry => entry.item.command?.title === 'TODO'));
});

test('DataGrip Notifications button, Settings Cancel and Apply use the live panel and balloon location', async () => {
  const balloonKey = 'rocketbrain.database.displayBalloonNotifications';
  const locationKey = 'workbench.notifications.position';
  const values = new Map([[balloonKey, true], [locationKey, 'bottom-right']]);
  const writes = [];
  let onConfigurationChange;
  const configurationService = {
    keys: () => ({ default: [balloonKey, locationKey] }),
    getValue: key => values.get(key),
    inspect: key => ({ defaultValue: key === balloonKey ? true : 'bottom-right', userValue: values.get(key) }),
    onDidChangeConfiguration(listener) { onConfigurationChange = listener; return { dispose() {} }; },
    async updateValue(key, value, target) {
      writes.push([key, value, target]); values.set(key, value);
      onConfigurationChange?.({ affectsConfiguration: requested => requested === key });
    }
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  await flush();
  const notifications = workbench.button('Notifications');
  assert.ok(notifications);
  notifications.click(); await flush();
  assert.ok(workbench.events.some(([kind, id]) => kind === 'open-container' &&
    id === 'workbench.view.extension.rocketbrain-db-notifications'));
  assert.ok(workbench.menus.some(entry => entry.item.command?.title === 'Notifications'));
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = name => descendants(dialog()).find(element => element.attributes.get('aria-label') === name);
  const button = name => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === name);
  const stage = async () => {
    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'notifications' });
    assert.ok(dialog());
    assert.ok(descendants(dialog()).some(element => element.textContent === 'Notifications'));
    field('Display balloon notifications').checked = false;
    field('Display balloon notifications').listeners.get('change')();
    field('Notification location').value = 'top-right';
    field('Notification location').listeners.get('change')();
  };
  await stage(); button('Cancel').click();
  assert.deepEqual(writes, []);
  assert.equal(workbench.root.dataset.rocketbrainDatabaseBalloons, 'shown');
  await stage(); button('Apply').click(); await flush();
  assert.deepEqual(writes, [[balloonKey, false, 2], [locationKey, 'top-right', 2]]);
  assert.equal(workbench.root.dataset.rocketbrainDatabaseBalloons, 'hidden');
  assert.equal(values.get(locationKey), 'top-right');
  button('Cancel').click();
});

test('DataGrip Notifications timeline snapshots and clear actions use only current native entries', async () => {
  const items = [
    { severity: 3, message: { raw: '<query failed>' }, source: 'Database', close() { items.splice(items.indexOf(this), 1); } },
    { severity: 1, message: { raw: 'Connected' }, source: 'Database', close() { items.splice(items.indexOf(this), 1); } },
  ];
  const workbench = createWorkbench('datagrip', false, 1, [], {
    notificationService: { model: { notifications: items }, error: assert.fail, info() {} }
  });
  const snapshot = await workbench.commands.executeCommand('rocketbrain.desktop.notificationsSnapshot');
  assert.equal(snapshot.available, true);
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot.notifications.map(item => item.message))),
    ['<query failed>', 'Connected']);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.notificationClearOne', snapshot.notifications[0].id), true);
  assert.equal(items.length, 1);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.notificationClearOne', snapshot.notifications[0].id), false);
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.notificationsClearAll'), true);
  assert.equal(items.length, 0);
});

test('DataGrip mapping Remove, Edit and Ignore follow Settings Cancel and Apply', async () => {
  const root = 'C:\\Projects\\attached-db';
  let mapped = true;
  let configured = true;
  let ignoredRoots = [];
  let revision = 1;
  const applied = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.project.directoryMappings': () => ({ status: 'listed', gitAvailable: true,
      revision: `rev${revision}`, ignoredRoots, unregisteredRoots: mapped ? [] : [root],
      mappings: [{ path: root, directory: root, vcs: mapped ? 'Git' : '', detected: true, configured }] }),
    'rocketbrain.db.project.applyDirectoryMappings': request => {
      applied.push(request);
      mapped = request.mappings.some(row => row.directory === root && row.vcs === 'Git');
      configured = request.mappings.some(row => row.directory === root);
      ignoredRoots = [...request.ignoredRoots]; revision++;
      return { status: 'applied' };
    },
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(element => element.attributes.get('aria-label') === 'Settings');
  const action = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  const open = async () => {
    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'version-control' });
    await flush(); await flush();
  };
  await open();
  descendants(dialog()).find(element => element.attributes.get('aria-label') === `Mapping ${root}`).click();
  await flush();
  action('Remove').click(); await flush();
  assert.equal(applied.length, 0);
  action('Cancel').click();
  assert.equal(applied.length, 0, 'Cancel must discard the staged removal');

  await open();
  descendants(dialog()).find(element => element.attributes.get('aria-label') === `Mapping ${root}`).click();
  await flush();
  action('Edit…').click();
  const editor = descendants(dialog()).find(element => element.attributes.get('aria-label') === 'Edit VCS Directory Mapping');
  assert.ok(editor);
  descendants(editor).find(element => element.attributes.get('aria-label') === 'VCS').value = 'None';
  descendants(editor).find(element => element.tag === 'button' && element.textContent === 'OK').click();
  await flush(); await flush();
  assert.equal(applied.length, 0);
  action('Apply').click(); await flush(); await flush();
  assert.equal(applied.length, 1);
  assert.equal(mapped, false);
  assert.ok(action('Ignore'));
  action('Ignore').click(); await flush(); await flush();
  assert.equal(applied.length, 1);
  action('Apply').click(); await flush(); await flush();
  assert.deepEqual(ignoredRoots, [root]);
  assert.equal(applied.length, 2);
  assert.equal(descendants(dialog()).some(element => element.attributes.get('aria-label') === `Mapping ${root}`), false);
  assert.ok(action('Unignore'));
  action('Unignore').click(); await flush(); await flush();
  action('Apply').click(); await flush(); await flush();
  assert.deepEqual(ignoredRoots, []);
  assert.equal(applied.length, 3);
});

test('DataGrip Settings keeps a staged mapping when Apply reports a stale revision', async () => {
  const root = 'C:\\Projects\\stale-db';
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.project.directoryMappings': () => ({ status: 'listed', revision: 'old',
      gitAvailable: true, mappings: [{ path: root, directory: root, vcs: '', configured: false }] }),
    'rocketbrain.db.project.applyDirectoryMappings': () => ({ status: 'failed',
      message: 'Directory mappings changed while Settings was open. Reopen Settings.' }),
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'version-control' });
  await flush(); await flush();
  const dialog = descendants(workbench.root).find(element => element.attributes.get('aria-label') === 'Settings');
  const action = label => descendants(dialog).find(element => element.tag === 'button' && element.textContent === label);
  action('Add…').click();
  const editor = descendants(dialog).find(element => element.attributes.get('aria-label') === 'Add VCS Directory Mapping');
  descendants(editor).find(element => element.tag === 'button' && element.textContent === 'OK').click();
  await flush(); await flush();
  action('Apply').click(); await flush(); await flush();
  assert.ok(descendants(dialog).some(element => String(element.textContent || '').includes('Reopen Settings.')));
  assert.equal(action('Apply').disabled, false, 'the uncommitted choice remains available for review');
});

test('DataGrip Settings shows a saved Git choice when Git activation is temporarily unavailable', async () => {
  const root = 'C:\\Projects\\offline-db';
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.project.directoryMappings': () => ({ status: 'listed', revision: 'rev1',
      gitAvailable: false, mappings: [{ path: root, directory: root, vcs: '',
        configured: true, configuredVcs: 'Git', detected: false }] }),
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'version-control' });
  await flush(); await flush();
  const dialog = descendants(workbench.root).find(element => element.attributes.get('aria-label') === 'Settings');
  const row = descendants(dialog).find(element => element.attributes.get('aria-label') === `Mapping ${root}`);
  assert.ok(row);
  assert.ok(descendants(row).some(element => element.textContent === 'Git'));
  assert.ok(descendants(dialog).some(element => element.textContent === 'Git integration is unavailable.'));
});

test('DataGrip default project shows an attached clone in Directory Mappings and disables Add when empty', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const create = mappings => createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.db.project.directoryMappings': () => ({ status: 'listed', projectKind: 'default',
      gitAvailable: true, revision: 'rev1', mappings }),
  } });
  const empty = create([]);
  await empty.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'version-control' });
  await flush(); await flush();
  const emptyDialog = descendants(empty.root).find(element => element.attributes.get('aria-label') === 'Settings');
  assert.ok(emptyDialog);
  assert.equal(descendants(emptyDialog).find(element => element.tag === 'button' && element.textContent === 'Add…').disabled, true);
  const attached = create([{ path: 'C:\\Projects\\cloned-db', vcs: '' }]);
  await attached.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'version-control' });
  await flush(); await flush();
  const dialog = descendants(attached.root).find(element => element.attributes.get('aria-label') === 'Settings');
  assert.ok(dialog);
  assert.ok(descendants(dialog).some(element => element.textContent === 'C:\\Projects\\cloned-db'));
  assert.equal(descendants(dialog).find(element => element.tag === 'button' && element.textContent === 'Add…').disabled, false);
});

test('Alt+Backtick VCS Operations opens before Git exists and reaches version control setup in both modes', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  for (const mode of ['intellij', 'datagrip']) {
    const workbench = createWorkbench(mode, false, 1, [], { externalCommands: {
      [mode === 'intellij' ? 'rocketbrain.idea.vcs.directoryMappings' :
        'rocketbrain.db.project.directoryMappings']: () => mode === 'intellij' ?
        { status: 'listed', projectRoot: 'C:\\Projects\\sample', gitAvailable: true, mappings: [] } :
        { status: 'listed', gitAvailable: true, mappings: [{ path: 'C:\\Projects\\sample', vcs: '' }] },
    } });
    await workbench.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
    const popup = descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'VCS Operations');
    assert.ok(popup);
    const actions = descendants(popup).filter(item => item.tag === 'button');
    const action = label => actions.find(item => item.textContent === label);
    assert.equal(action('Enable Version Control Integration…').disabled, false);
    assert.equal(action('Commit…').disabled, true);
    assert.equal(action('Update Project…').disabled, true);
    assert.equal(action('Directory Mappings…').disabled, false);
    action('Enable Version Control Integration…').click();
    await flush(); await flush();
    assert.equal(descendants(workbench.root).some(item => item.attributes.get('aria-label') === 'VCS Operations'), false);
    assert.ok(descendants(workbench.root).some(item =>
      item.attributes.get('aria-label') === 'Enable Version Control Integration'));
  }
});

test('VCS Operations Push dispatches the Git provider command in both modes', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  for (const mode of ['intellij', 'datagrip']) {
    const pushes = [];
    const workbench = createWorkbench(mode, false, 1, [], {
      externalCommands: { 'git.push': () => pushes.push(mode) }
    });
    workbench.updateContext('gitOpenRepositoryCount', 1);
    await workbench.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
    const popup = descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'VCS Operations');
    assert.ok(popup);
    const push = descendants(popup).find(item => item.tag === 'button' && item.textContent === 'Push…');
    assert.equal(push.disabled, false);
    push.click();
    await flush();
    assert.deepEqual(pushes, [mode]);
    assert.equal(workbench.events.filter(([kind, id]) => kind === 'command' && id === 'git.push').length, 1);
    assert.equal(workbench.events.some(([, id]) => id === 'rocketbrain.editor.pushChanges'), false);
  }
});

test('DataGrip virtual default routes VCS Operations to project creation without enabling Git', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const popupOf = workbench => descendants(workbench.root).find(item =>
    item.attributes.get('aria-label') === 'VCS Operations');
  const projectCommands = ['rocketbrain.db.project.new', 'rocketbrain.db.project.open'];
  for (const projectCommand of projectCommands) {
    const profileStorage = new Map();
    const workbench = createWorkbench('datagrip', false, 0, [], {
      firstRun: true, profileStorage,
      externalCommands: { [projectCommand]: () => undefined },
    });
    await flush();
    await workbench.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
    assert.equal(popupOf(workbench), undefined, 'the unfinished first-run choice is not a default project');
    descendants(workbench.firstRun).find(item => item.tag === 'button' && item.textContent === 'Skip Import').click();
    await flush();
    workbench.updateContext('gitOpenRepositoryCount', 1);
    await workbench.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
    const popup = popupOf(workbench);
    assert.ok(popup);
    assert.match(descendants(popup).find(item => item.tag === 'p').textContent,
      /default project has no project folder.*Create or open a project/);
    const action = label => descendants(popup).find(item => item.tag === 'button' && item.textContent === label);
    assert.equal(action('Enable Version Control Integration…').disabled, true);
    assert.equal(action('New Project…').disabled, false);
    assert.equal(action('Open Project…').disabled, false);
    assert.equal(action('Commit…'), undefined);
    action('Enable Version Control Integration…').click(); await flush();
    assert.ok(popupOf(workbench), 'disabled Enable leaves the project choice open');
    assert.equal(workbench.events.some(event => event[1] === 'rocketbrain.desktop.enableVersionControlIntegration'), false);
    action(projectCommand === 'rocketbrain.db.project.new' ? 'New Project…' : 'Open Project…').click();
    await flush();
    assert.equal(popupOf(workbench), undefined);
    assert.equal(workbench.events.filter(event => event[1] === projectCommand).length, 1);
    assert.equal(workbench.events.some(event => ['rocketbrain.db.project.mapGitDirectory', 'git.init']
      .includes(event[1])), false);
  }
  const java = createWorkbench('intellij', false, 0);
  await java.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
  assert.equal(popupOf(java), undefined, 'an empty Java window does not inherit DataGrip default behavior');
});

test('VCS Operations cannot enable integration after its project folder closes', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const workbench = createWorkbench('datagrip');
  await workbench.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
  const popup = descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'VCS Operations');
  const enable = descendants(popup).find(item => item.tag === 'button' &&
    item.textContent === 'Enable Version Control Integration…');
  assert.equal(enable.disabled, false);
  workbench.updateContext('workspaceFolderCount', 0);
  enable.click(); await flush();
  assert.equal(descendants(workbench.root).some(item => item.attributes.get('aria-label') === 'VCS Operations'), false);
  assert.equal(workbench.events.some(event => event[1] === 'rocketbrain.desktop.enableVersionControlIntegration'), false);
});

test('VCS Operations searches actions and routes existing Git actions to the active product', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  for (const mode of ['intellij', 'datagrip']) {
    const workbench = createWorkbench(mode);
    workbench.updateContext('gitOpenRepositoryCount', 1);
    await workbench.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
    const popup = descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'VCS Operations');
    const search = descendants(popup).find(item => item.attributes.get('aria-label') === 'Search VCS actions');
    search.value = 'commit'; search.listeners.get('input')();
    const commit = descendants(popup).find(item => item.tag === 'button' && item.textContent === 'Commit…');
    assert.equal(commit.disabled, false);
    assert.equal(descendants(popup).some(item => item.textContent === 'Update Project…'), false);
    commit.click(); await flush();
    assert.equal(descendants(workbench.root).some(item => item.attributes.get('aria-label') === 'VCS Operations'), false);
    assert.ok(workbench.events.some(event => event[1] ===
      (mode === 'intellij' ? 'rocketbrain.vcs.commit.show' : 'git.commit')));
  }
});

test('VCS Operations opens Directory Mappings at its settings page and Escape restores focus', async () => {
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.project.directoryMappings': () => ({ status: 'listed', gitAvailable: true,
      mappings: [{ path: 'C:\\Projects\\sql-repo', vcs: '' }] }),
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
  let popup = descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'VCS Operations');
  const settings = descendants(popup).find(item => item.textContent === 'Directory Mappings…');
  settings.click(); await flush(); await flush();
  assert.ok(descendants(workbench.root).some(item => item.attributes.get('aria-label') === 'Settings'));
  const closeSettings = descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'Settings');
  descendants(closeSettings).find(item => item.tag === 'button' && item.textContent === 'Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.vcsOperationsPopup');
  popup = descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'VCS Operations');
  popup.listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(descendants(workbench.root).some(item => item.attributes.get('aria-label') === 'VCS Operations'), false);
});

test('IntelliJ Settings stages Git mapping edits until Apply and VCS enablement uses its own dialog', async () => {
  const root = 'C:\\Projects\\java-repo';
  let mappings = [{ directory: root, vcs: 'Git', valid: true }];
  const applied = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.idea.vcs.directoryMappings': () => ({ status: 'listed', projectRoot: root,
      gitAvailable: true, mappings, unregisteredRoots: [], ignoredRoots: [] }),
    'rocketbrain.idea.vcs.applyDirectoryMappings': request => {
      applied.push(request);
      mappings = request.mappings.map(row => ({ ...row, valid: true }));
      return { status: 'applied' };
    },
    'rocketbrain.idea.vcs.enableVersionControlIntegration': () => {
      applied.push({ mappings: [{ directory: root, vcs: 'Git' }], ignoredRoots: [] });
      return { status: 'enabled', initialized: true };
    },
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(element => element.attributes.get('aria-label') === 'Settings');
  const action = (host, label) => descendants(host).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'version-control' });
  await flush(); await flush();
  assert.ok(dialog());
  assert.ok(descendants(dialog()).some(element => element.textContent === 'Version Control › Directory Mappings'));
  action(dialog(), `Mapping ${root}`)?.click();
  const mappingRow = descendants(dialog()).find(element => element.attributes.get('aria-label') === `Mapping ${root}`);
  assert.ok(mappingRow);
  mappingRow.click(); await flush();
  action(dialog(), 'Edit…').click();
  const editor = descendants(dialog()).find(element => element.attributes.get('aria-label') === 'Edit VCS Directory Mapping');
  assert.ok(editor);
  const vcs = descendants(editor).find(element => element.attributes.get('aria-label') === 'VCS');
  vcs.value = 'None';
  action(editor, 'OK').click(); await flush();
  assert.equal(applied.length, 0, 'editing the visible row must not persist before Apply');
  action(dialog(), 'Apply').click(); await flush(); await flush();
  assert.equal(applied.length, 1);
  assert.equal(applied[0].mappings[0].vcs, 'None');
  action(dialog(), 'Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.enableVersionControlIntegration');
  await flush();
  const enable = descendants(workbench.root).find(element =>
    element.attributes.get('aria-label') === 'Enable Version Control Integration');
  assert.ok(enable);
  action(enable, 'OK').click(); await flush(); await flush();
  assert.equal(applied.length, 2);
  assert.equal(applied[1].mappings[0].vcs, 'Git');
});

test('IntelliJ ignored Git roots can be restored from Settings before or after Apply', async () => {
  const root = 'C:\\Projects\\ignored-repo';
  let ignoredRoots = [];
  const applied = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.idea.vcs.directoryMappings': () => ({ status: 'listed', projectRoot: root,
      gitAvailable: true, mappings: [{ directory: root, vcs: 'None' }],
      unregisteredRoots: [root], ignoredRoots }),
    'rocketbrain.idea.vcs.applyDirectoryMappings': request => {
      applied.push(request); ignoredRoots = request.ignoredRoots; return { status: 'applied' };
    }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(element => element.attributes.get('aria-label') === 'Settings');
  const action = label => descendants(dialog()).find(element => element.tag === 'button' && element.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'version-control' });
  await flush(); await flush();
  action('Ignore').click(); await flush();
  assert.ok(action('Unignore'));
  action('Apply').click(); await flush(); await flush();
  assert.deepEqual(Array.from(applied[0].ignoredRoots), [root]);
  assert.ok(action('Unignore'));
  action('Unignore').click(); await flush();
  action('Apply').click(); await flush(); await flush();
  assert.deepEqual(Array.from(applied[1].ignoredRoots), []);
});

test('IntelliJ GitHub Settings exposes all three account routes and validates Enterprise token generation', async () => {
  const authenticate = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.cloneAccountsDetailed': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': request => {
      authenticate.push(request);
      return { status: 'cancelled', message: 'Sign-in cancelled.' };
    },
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'Settings');
  const find = (host, predicate) => descendants(host).find(predicate);
  const button = (host, label) => find(host, item => item.tag === 'button' && item.textContent === label);
  const field = (host, label) => find(host, item => item.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'github-accounts' });
  await flush();
  assert.ok(find(dialog(), item => item.attributes.get('aria-label') === 'Version Control > GitHub'));
  assert.ok(find(dialog(), item => item.attributes.get('aria-label') === 'GitHub accounts'));
  button(dialog(), 'Add').click();
  const choices = ['Log In via GitHub', 'Log In with Token', 'Log In to GitHub Enterprise'];
  for (const choice of choices) assert.equal(button(dialog(), choice).attributes.get('role'), 'menuitem');
  button(dialog(), 'Log In to GitHub Enterprise').click();
  let accountDialog = field(workbench.root, 'Add GitHub Enterprise Account');
  assert.equal(accountDialog.attributes.get('aria-modal'), 'true');
  const server = field(accountDialog, 'Server');
  const token = field(accountDialog, 'Token');
  assert.equal(token.type, 'password');
  assert.equal(button(accountDialog, 'Generate').disabled, true);
  server.value = 'ghe.example.com'; server.listeners.get('input')();
  assert.equal(button(accountDialog, 'Generate').disabled, false);
  button(accountDialog, 'Generate').click(); await flush();
  const opened = workbench.events.find(event => event[1] === 'vscode.open');
  assert.equal(opened[2].toString(), 'https://ghe.example.com/settings/tokens/new');
  server.value = 'http://ghe.example.com'; server.listeners.get('input')();
  assert.equal(button(accountDialog, 'Generate').disabled, true);
  button(accountDialog, 'Cancel').click(); await flush();
  assert.equal(field(workbench.root, 'Add GitHub Enterprise Account'), undefined);
  assert.deepEqual(authenticate, [], 'cancel before saving must not authenticate');

  button(dialog(), 'Add').click(); button(dialog(), 'Log In with Token').click();
  accountDialog = field(workbench.root, 'Add GitHub Account');
  assert.ok(accountDialog);
  assert.equal(field(accountDialog, 'Server'), undefined, 'public GitHub uses its fixed host');
  assert.equal(field(accountDialog, 'Token').type, 'password');
  button(accountDialog, 'Generate').click(); await flush();
  assert.equal(workbench.events.filter(event => event[1] === 'vscode.open').at(-1)[2].toString(),
    'https://github.com/settings/tokens/new');
  button(accountDialog, 'Cancel').click(); await flush();

  button(dialog(), 'Add').click(); button(dialog(), 'Log In via GitHub').click(); await flush();
  assert.equal(authenticate.length, 1);
  assert.equal(authenticate[0].provider, 'github');
  assert.equal(authenticate[0].server, 'https://github.com');
  assert.equal(authenticate[0].token, undefined);
  assert.ok(find(dialog(), item => item.textContent === 'Sign-in cancelled.'));
  button(dialog(), 'Cancel').click();
});

test('IntelliJ GitHub Settings stores a selected account, switches project default, and removes only the selected account', async () => {
  let accounts = [{ id: 'github:alice', provider: 'github', server: 'https://github.com',
    accountLabel: 'alice', source: 'saved', defaultForProject: true },
  { id: 'enterprise:bob', provider: 'githubEnterprise', server: 'https://ghe.example.com',
    accountLabel: 'bob', source: 'external', defaultForProject: false }];
  const calls = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.cloneAccountsDetailed': () => ({ status: 'listed', accounts }),
    'rocketbrain.cloneAuthenticate': request => {
      calls.push(['authenticate', request]);
      accounts = [...accounts, { id: 'github:carol', provider: 'github', server: 'https://github.com',
        accountLabel: 'carol', source: 'saved', defaultForProject: false }];
      return { status: 'connected', accountId: 'github:carol' };
    },
    'rocketbrain.cloneSetDefaultAccount': request => {
      calls.push(['default', request]);
      accounts = accounts.map(account => ({ ...account, defaultForProject: account.id === request.accountId }));
      return { status: 'selected', accountId: request.accountId };
    },
    'rocketbrain.cloneRemoveAccount': request => {
      calls.push(['remove', request]);
      accounts = accounts.filter(account => account.id !== request.accountId);
      return { status: 'removed', accountId: request.accountId };
    },
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'Settings');
  const find = (host, predicate) => descendants(host).find(predicate);
  const button = (host, label) => find(host, item => item.tag === 'button' && item.textContent === label);
  const field = (host, label) => find(host, item => item.attributes.get('aria-label') === label);
  const row = accountLabel => find(dialog(), item => item.tag === 'button' &&
    item.attributes.get('aria-label')?.startsWith(`${accountLabel} · `));
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'github-accounts' });
  await flush();
  assert.ok(row('alice')); assert.ok(row('bob'));
  row('bob').click();
  assert.equal(button(dialog(), 'Remove').disabled, true, 'external credentials cannot be deleted locally');
  button(dialog(), 'Add').click(); button(dialog(), 'Log In with Token').click();
  const accountDialog = field(workbench.root, 'Add GitHub Account');
  field(accountDialog, 'Token').value = 'test-secret-do-not-render';
  button(accountDialog, 'Add Account').click(); await flush(); await flush();
  assert.equal(calls[0][0], 'authenticate');
  assert.equal(calls[0][1].token, 'test-secret-do-not-render');
  assert.equal(calls[0][1].rememberToken, true);
  assert.ok(row('carol'));
  assert.equal(field(workbench.root, 'Add GitHub Account'), undefined);
  assert.equal(descendants(dialog()).some(item => String(item.textContent || '').includes('test-secret-do-not-render') ||
    String(item.value || '').includes('test-secret-do-not-render')), false, 'token must not appear in account list');
  row('carol').click();
  button(dialog(), 'Set as Default').click(); await flush(); await flush();
  assert.equal(calls[1][0], 'default');
  assert.equal(calls[1][1].accountId, 'github:carol');
  assert.equal(accounts.find(account => account.id === 'github:carol').defaultForProject, true);
  row('carol').click();
  button(dialog(), 'Remove').click(); await flush(); await flush();
  assert.equal(calls[2][0], 'remove');
  assert.equal(calls[2][1].accountId, 'github:carol');
  assert.equal(row('carol'), undefined);
  assert.ok(row('alice'));
  assert.ok(row('bob'));
  button(dialog(), 'Cancel').click();
});

test('IntelliJ GitHub Settings keeps failed authentication out of the account list', async () => {
  let saved = 0;
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.cloneAccountsDetailed': () => ({ status: 'listed', accounts: [] }),
    'rocketbrain.cloneAuthenticate': () => { saved++; return { status: 'error', message: 'Invalid token.' }; },
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'Settings');
  const find = (host, predicate) => descendants(host).find(predicate);
  const button = (host, label) => find(host, item => item.tag === 'button' && item.textContent === label);
  const field = (host, label) => find(host, item => item.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'github-accounts' });
  await flush();
  button(dialog(), 'Add').click(); button(dialog(), 'Log In with Token').click();
  const accountDialog = field(workbench.root, 'Add GitHub Account');
  field(accountDialog, 'Token').value = 'invalid-test-secret';
  button(accountDialog, 'Add Account').click(); await flush();
  assert.equal(saved, 1);
  assert.ok(find(accountDialog, item => item.textContent === 'Invalid token.'));
  assert.equal(field(accountDialog, 'Token').value, '');
  assert.ok(find(dialog(), item => item.textContent === 'No GitHub accounts.'));
  button(accountDialog, 'Cancel').click();
  button(dialog(), 'Cancel').click();
});

test('a late VCS mapping response cannot open an IntelliJ dialog after switching to DataGrip', async () => {
  let resolveList;
  const pending = new Promise(resolve => { resolveList = resolve; });
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.idea.vcs.directoryMappings': () => pending
  } });
  const opening = workbench.commands.executeCommand('rocketbrain.desktop.enableVersionControlIntegration');
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  resolveList({ status: 'listed', projectRoot: 'C:\\Projects\\java-repo', gitAvailable: true,
    mappings: [], ignoredRoots: [] });
  await opening; await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  assert.equal(descendants(workbench.root).some(element =>
    element.attributes.get('aria-label') === 'Enable Version Control Integration'), false);
});

test('Clone opens a trusted project only after the native trust transition and effective check', async () => {
  let finishTrust;
  const trustTransition = new Promise(resolve => { finishTrust = resolve; });
  const trustEvents = [];
  const workbench = createWorkbench('intellij', false, 0, [], {
    externalCommands: {
      'rocketbrain.cloneStatus': () => ({ status: 'running' }),
      'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination: 'C:\\Projects\\sample', opened: false }),
      'rocketbrain.openClonedProject': () => ({ status: 'opening' }),
    },
    trustService: {
      async setUrisTrust(uris, trusted) {
        trustEvents.push(['set', uris[0].fsPath, trusted]);
        await trustTransition;
      },
      async getUriTrustInfo(uri) { trustEvents.push(['check', uri.fsPath]); return { uri, trusted: true }; },
    },
  });
  const { action } = await completeSyntheticClone(workbench);
  action('Trust Project').click();
  await flush();
  assert.deepEqual(trustEvents, [['set', 'C:\\Projects\\sample', true]]);
  assert.equal(workbench.events.some(event => event[1] === 'rocketbrain.openClonedProject'), false);
  finishTrust();
  await flush();
  await flush();
  assert.deepEqual(trustEvents.at(-1), ['check', 'C:\\Projects\\sample']);
  const opened = workbench.events.find(event => event[1] === 'rocketbrain.openClonedProject');
  assert.ok(opened);
  assert.equal(opened[2].safeMode, false);
});

test('Clone distinguishes opened folders from Java import completion in its result notice', async () => {
  for (const result of [
    { status: 'opening', requiresContinuation: true },
    { status: 'opening', model: 'folder', requiresContinuation: false },
    { status: 'imported' },
    { status: 'imported', completeness: 'partial' },
    { status: 'source-indexed' },
    { status: 'review-required' },
    { status: 'review-required', reason: 'source-roots-unobserved',
      expectedJavaRoots: 16, observedJavaRoots: 15, unobservedJavaRoots: 1,
      reviewedModules: 15, observedModules: 15, unobservedReviewedModules: 0,
      noNewJdtComponent: true },
  ]) {
    const workbench = createWorkbench('intellij', false, 0, [], {
      externalCommands: {
        'rocketbrain.cloneStatus': () => ({ status: 'running' }),
        'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination: 'C:\\Projects\\sample', opened: false }),
        'rocketbrain.openClonedProject': () => result,
      },
      trustService: {
        async setUrisTrust() {},
        async getUriTrustInfo(uri) { return { uri, trusted: true }; },
      },
    });
    const { action, dialog, descendants } = await completeSyntheticClone(workbench);
    action('Trust Project').click();
    await flush(); await flush();
    assert.equal(descendants(workbench.root).includes(dialog), false);
    const notice = workbench.events.find(event => event[0] === 'info')?.[1];
    assert.ok(notice);
    if (result.requiresContinuation) assert.match(notice, /Java import continues.*Java Projects/);
    else if (result.model === 'folder') assert.match(notice, /build file with Import Project/);
    else if (result.status === 'source-indexed') assert.match(notice, /source index attached.*model import remains incomplete/);
    else if (result.status === 'imported' && result.completeness === 'partial')
      assert.match(notice, /components are available, but the full Gradle model is unverified/);
    else if (result.status === 'review-required' && result.reason === 'source-roots-unobserved')
      assert.match(notice, /JDT reported 15\/15 reviewed Java modules and 15\/16 reviewed Java source roots\. No new JDT project component was observed during this import attempt\. Java import needs review/);
    else if (result.status === 'review-required')
      assert.match(notice, /Repository cloned\. Java import needs review in Java Projects\./);
    else assert.match(notice, /Java project imported/);
  }
});

test('Open Project trust dialog follows observed choices and confirms the chosen scope', async () => {
  const state = new Map(), calls = [];
  const workbench = createWorkbench('intellij', false, 0, [], {
    trustService: {
      async setUrisTrust(uris, trusted) { calls.push(['set', uris[0].fsPath, trusted]); state.set(uris[0].fsPath, trusted); },
      async getUriTrustInfo(uri) { calls.push(['get', uri.fsPath]); return { uri,
        trusted: [...state].some(([scope, value]) => value === true &&
          (scope === uri.fsPath || uri.fsPath.startsWith(scope + '\\'))) }; },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const pending = workbench.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
    { path: 'C:\\Projects\\maven-one' });
  await flush();
  const dialog = descendants(workbench.root).find(item => item.className === 'rb-project-trust-dialog');
  assert.ok(dialog);
  const all = descendants(dialog);
  assert.equal(dialog.attributes.get('aria-label'), "Trust and Open Project 'maven-one'?");
  assert.ok(all.some(item => item.textContent === "Trust all projects in 'Projects' folder"));
  assert.ok(all.some(item => String(item.textContent || '').includes('Safe Mode')));
  const buttons = all.filter(item => item.tag === 'button').map(item => item.textContent);
  assert.deepEqual(buttons, ['?', 'Trust Project', 'Preview in Safe Mode', "Don't Open"]);
  const check = all.find(item => item.tag === 'input' && !item.disabled);
  assert.equal(check.checked, false);
  check.checked = true;
  all.find(item => item.textContent === 'Trust Project').click();
  const result = await pending;
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { status: 'trusted', path: 'C:\\Projects\\maven-one' });
  assert.ok(calls.some(call => call[0] === 'set' && call[1] === 'C:\\Projects' && call[2] === true));
  assert.equal(descendants(workbench.root).includes(dialog), false);
});

test('Open or Import Project shows the observed Maven and Eclipse radio choices', async () => {
  const workbench = createWorkbench('intellij', false, 0);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const request = { path: 'C:\\Projects\\mixed-app', models: [
    { file: 'pom.xml', model: 'maven', label: 'Maven project' },
    { file: '.project', model: 'eclipse', label: 'Eclipse project' }
  ] };
  const pending = workbench.commands.executeCommand('rocketbrain.desktop.projectModelDialog', request);
  await flush();
  const dialog = descendants(workbench.root).find(item => item.className === 'rb-project-model-dialog');
  assert.ok(dialog);
  assert.equal(dialog.attributes.get('aria-label'), 'Open or Import Project');
  const all = descendants(dialog);
  assert.ok(all.some(item => item.textContent === "Found 2 project configurations in 'mixed-app':"));
  assert.ok(all.some(item => item.textContent === 'Open as:'));
  const radios = all.filter(item => item.tag === 'input' && item.type === 'radio');
  assert.equal(radios.length, 2);
  assert.deepEqual(radios.map(item => item.value), ['pom.xml', '.project']);
  assert.equal(radios[0].checked, true);
  assert.ok(all.some(item => item.textContent === 'Maven project'));
  assert.ok(all.some(item => item.textContent === 'Eclipse project'));
  radios[1].checked = true;
  radios[1].listeners.get('change')();
  assert.equal(radios[0].checked, false);
  all.find(item => item.textContent === 'OK').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)),
    { status: 'selected', file: '.project', model: 'eclipse' });
  assert.equal(descendants(workbench.root).includes(dialog), false);

  const cancelled = workbench.commands.executeCommand('rocketbrain.desktop.projectModelDialog', request);
  await flush();
  const second = descendants(workbench.root).find(item => item.className === 'rb-project-model-dialog');
  descendants(second).find(item => item.textContent === 'Cancel').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await cancelled)), { status: 'cancelled' });
});

test('Maven and Gradle first-import settings keep Back, Cancel, and selected values distinct', async () => {
  const workbench = createWorkbench('intellij', false, 0);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => descendants(workbench.root).find(item => item.className === 'rb-project-model-dialog');
  const field = name => descendants(dialog()).find(item => item.attributes.get('aria-label') === name);
  const button = label => descendants(dialog()).find(item => item.tag === 'button' && item.textContent === label);
  const gradle = { path: 'C:\\Projects\\service', model: 'gradle', distribution: 'wrapper',
    gradleHome: '', javaHome: '' };
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.buildImportSettingsDialog', gradle);
  await flush();
  assert.equal(dialog().attributes.get('aria-label'), 'Gradle Settings');
  assert.equal(field('Gradle home').disabled, true);
  field('Distribution').value = 'local'; field('Distribution').listeners.get('change')();
  assert.equal(field('Gradle home').disabled, false);
  field('Gradle home').value = 'C:\\Gradle\\gradle-8.14';
  field('Gradle JVM').value = 'C:\\JDK\\jdk-21';
  button('Back').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), { status: 'back' });
  pending = workbench.commands.executeCommand('rocketbrain.desktop.buildImportSettingsDialog', gradle);
  await flush();
  button('Cancel').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), { status: 'cancelled' });
  pending = workbench.commands.executeCommand('rocketbrain.desktop.buildImportSettingsDialog', gradle);
  await flush();
  field('Gradle user home').value = 'C:\\Gradle\\cache';
  button('Continue').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), {
    status: 'continue', distribution: 'wrapper', gradleHome: '', javaHome: '',
    userHome: 'C:\\Gradle\\cache'
  });
  const maven = { path: 'C:\\Projects\\service', model: 'maven', userSettings: '' };
  pending = workbench.commands.executeCommand('rocketbrain.desktop.buildImportSettingsDialog', maven);
  await flush();
  assert.equal(dialog().attributes.get('aria-label'), 'Maven Settings');
  field('User settings file').value = 'C:\\Config\\settings.xml';
  button('Continue').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)),
    { status: 'continue', userSettings: 'C:\\Config\\settings.xml', localRepository: '' });
  assert.equal(dialog(), undefined);
});

test('Build Tools settings stages Maven preference and Gradle distribution at their expected routes', async () => {
  const mavenToggle = 'rocketbrain.java.maven.showSettingsDialogForNewProjects';
  const runnerJre = 'rocketbrain.java.mavenRunnerJavaHome';
  const gradleDistribution = 'rocketbrain.java.gradleDistribution';
  const gradleUserHome = 'rocketbrain.java.gradleUserHome';
  const writes = [];
  const configurationService = {
    keys: () => ({ default: [mavenToggle, runnerJre, gradleDistribution, gradleUserHome] }),
    inspect: key => ({ defaultValue: key === mavenToggle ? false :
      key === gradleDistribution ? 'wrapper' : '',
      userValue: undefined, workspaceValue: undefined }),
    async updateValue(key, value, target) { writes.push([key, value, target]); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'build-tools-maven' });
  const dialog = workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const all = () => descendants(dialog);
  assert.ok(all().some(item => item.attributes.get('aria-label') === 'Build, Execution, Deployment > Build Tools > Maven'));
  const toggle = all().find(item => item.attributes.get('aria-label') === 'Show settings dialog for new Maven projects');
  toggle.checked = true; toggle.listeners.get('change')();
  all().find(item => item.tag === 'button' && item.textContent === 'Apply').click();
  await flush();
  assert.deepEqual(writes, [[mavenToggle, true, 2]]);
  all().find(item => item.attributes.get('aria-label') === 'Build, Execution, Deployment > Build Tools > Gradle').click();
  const select = all().find(item => item.attributes.get('aria-label') === 'Distribution');
  select.value = 'local'; select.listeners.get('change')();
  all().find(item => item.tag === 'button' && item.textContent === 'Apply').click();
  await flush();
  assert.deepEqual(writes.at(-1), [gradleDistribution, 'local', 2]);
  const userHome = all().find(item => item.attributes.get('aria-label') === 'Gradle user home');
  userHome.value = 'C:\\Gradle\\cache'; userHome.listeners.get('input')();
  all().find(item => item.tag === 'button' && item.textContent === 'Apply').click();
  await flush();
  assert.deepEqual(writes.at(-1), [gradleUserHome, 'C:\\Gradle\\cache', 2]);
  all().find(item => item.attributes.get('aria-label') ===
    'Build, Execution, Deployment > Build Tools > Maven > Runner').click();
  const jre = all().find(item => item.attributes.get('aria-label') === 'JRE');
  jre.value = 'C:\\JDK\\maven-runner'; jre.listeners.get('input')();
  all().find(item => item.tag === 'button' && item.textContent === 'Apply').click();
  await flush();
  assert.deepEqual(writes.at(-1), [runnerJre, 'C:\\JDK\\maven-runner', 2]);
});

test('Settings for New Projects keeps a separate application scope and initializes later Java projects', async () => {
  const prefix = 'rocketbrain.java.newProject.';
  const defaults = new Map([
    ['defaultParent', ''], ['defaultBuildSystem', 'intellij'], ['defaultGradleDsl', 'kotlin'],
    ['defaultGroupId', 'org.example'], ['defaultCreateGitRepository', false], ['defaultAddSampleCode', true],
  ]);
  const stored = new Map();
  const writes = [];
  const reviews = [];
  const pickerParents = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()].map(key => prefix + key) }),
    inspect: key => ({ defaultValue: defaults.get(key.slice(prefix.length)), userValue: stored.get(key),
      workspaceValue: undefined }),
    async updateValue(key, value, target) {
      writes.push([key, value, target]); stored.set(key, value);
    },
  };
  const newProjectDefaults = () => ({
    parent: stored.get(prefix + 'defaultParent') || 'C:\\Projects', jdkHome: 'C:\\JDK',
    buildSystem: stored.get(prefix + 'defaultBuildSystem') || 'intellij',
    gradleDsl: stored.get(prefix + 'defaultGradleDsl') || 'kotlin',
    groupId: stored.get(prefix + 'defaultGroupId') || 'org.example',
    createGitRepository: stored.get(prefix + 'defaultCreateGitRepository') === true,
    addSampleCode: stored.get(prefix + 'defaultAddSampleCode') !== false,
  });
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService, externalCommands: {
    'rocketbrain.java.newProject.defaults': newProjectDefaults,
    'rocketbrain.java.newProject.pickParent': parent => { pickerParents.push(parent); return undefined; },
    'rocketbrain.java.newProject.review': request => {
      reviews.push(request); return { status: 'ready', reviewId: 'new-project-review' };
    },
    'rocketbrain.java.newProject.create': () => ({ status: 'failed', message: 'Stop after review.' }),
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const all = () => descendants(dialog());
  const field = label => all().find(item => item.attributes.get('aria-label') === label);
  const button = label => all().find(item => item.tag === 'button' && item.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsForNewProjects');
  assert.equal(dialog().attributes.get('aria-label'), 'Settings for New Projects');
  assert.ok(all().some(item => item.textContent === 'New projects'));
  assert.equal(field('Settings scope'), undefined, 'new-project defaults cannot target the opened project');
  assert.equal(field('Show settings dialog for new Maven projects'), undefined,
    'the new-project route no longer opens the Maven page');
  field('Build system').value = 'gradle'; field('Build system').listeners.get('change')();
  button('Cancel').click();
  assert.equal(writes.length, 0);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsForNewProjects');
  assert.equal(field('Build system').value, 'intellij', 'Cancel discards the pending default');
  field('Default project directory').value = 'relative/folder';
  field('Default project directory').listeners.get('input')();
  button('Apply').click(); await flush();
  assert.equal(writes.length, 0, 'a relative default directory cannot be silently ignored by the wizard');
  field('Default project directory').value = 'C:\\NewProjects';
  field('Default project directory').listeners.get('input')();
  field('Build system').value = 'gradle'; field('Build system').listeners.get('change')();
  field('Gradle DSL').value = 'groovy'; field('Gradle DSL').listeners.get('change')();
  field('GroupId').value = 'com.example'; field('GroupId').listeners.get('input')();
  field('Create Git repository').checked = true; field('Create Git repository').listeners.get('change')();
  field('Add sample code').checked = false; field('Add sample code').listeners.get('change')();
  button('Apply').click(); await flush();
  assert.equal(writes.length, 6);
  assert.ok(writes.every(([, , target]) => target === 2), 'future defaults persist at application scope');
  assert.equal(field('Build system').value, 'gradle', 'Apply persists values while keeping the dialog open');
  button('Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsForNewProjects');
  assert.equal(field('Build system').value, 'gradle', 'a new Settings dialog reads persisted defaults');
  assert.equal(field('Default project directory').value, 'C:\\NewProjects');
  button('Cancel').click();
  await workbench.commands.executeCommand('rocketbrain.desktop.newProjectDialog');
  await flush();
  const wizard = descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'New Project');
  const wizardField = label => descendants(wizard).find(item => item.attributes.get('aria-label') === label);
  const wizardCheck = label => descendants(wizard).find(item => item.className === 'rb-new-project-check' &&
    item.children[1]?.textContent === label)?.children[0];
  assert.equal(wizardField('Build system').value, 'gradle');
  assert.equal(wizardField('Gradle DSL').value, 'groovy');
  assert.equal(wizardField('Location').value, 'C:\\NewProjects\\untitled');
  descendants(wizard).find(item => item.tag === 'button' && item.textContent === 'Browse').click();
  await flush();
  assert.deepEqual(pickerParents, ['C:\\NewProjects']);
  assert.equal(wizardField('GroupId').value, 'com.example');
  assert.equal(wizardCheck('Create Git repository').checked, true);
  assert.equal(wizardCheck('Add sample code').checked, false);
  descendants(wizard).find(item => item.tag === 'button' && item.textContent === 'Create').click();
  await flush();
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0].buildSystem, 'gradle');
  assert.equal(reviews[0].gradleDsl, 'groovy');
  assert.equal(reviews[0].groupId, 'com.example');
  assert.equal(reviews[0].createGitRepository, true);
  assert.equal(reviews[0].addSampleCode, false);
});

test('late new-project defaults do not replace choices already made in the wizard', async () => {
  let resolveDefaults;
  const pendingDefaults = new Promise(resolve => { resolveDefaults = resolve; });
  const workbench = createWorkbench('intellij', false, 0, [], { externalCommands: {
    'rocketbrain.java.newProject.defaults': () => pendingDefaults,
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.newProjectDialog');
  const wizard = descendants(workbench.root).find(item => item.attributes.get('aria-label') === 'New Project');
  const field = label => descendants(wizard).find(item => item.attributes.get('aria-label') === label);
  const check = label => descendants(wizard).find(item => item.className === 'rb-new-project-check' &&
    item.children[1]?.textContent === label)?.children[0];
  field('Build system').value = 'maven'; field('Build system').listeners.get('change')();
  field('GroupId').value = 'org.chosen'; field('GroupId').listeners.get('input')();
  field('Location').value = 'C:\\Chosen\\Ledger'; field('Location').listeners.get('input')();
  check('Create Git repository').checked = true; check('Create Git repository').listeners.get('change')();
  resolveDefaults({ parent: 'C:\\Defaults', jdkHome: 'C:\\JDK', buildSystem: 'gradle',
    groupId: 'org.default', createGitRepository: false });
  await flush();
  assert.equal(field('Build system').value, 'maven');
  assert.equal(field('GroupId').value, 'org.chosen');
  assert.equal(field('Location').value, 'C:\\Chosen\\Ledger');
  assert.equal(check('Create Git repository').checked, true);
});

test('Open Project trust dialog keeps cancel free of trust changes and supports Safe Mode', async () => {
  const calls = [];
  const workbench = createWorkbench('intellij', false, 0, [], {
    trustService: {
      async setUrisTrust(uris, trusted) { calls.push([uris[0].fsPath, trusted]); },
      async getUriTrustInfo(uri) { return { uri, trusted: false }; },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
    { path: 'C:\\Projects\\maven-one' });
  await flush();
  let dialog = descendants(workbench.root).find(item => item.className === 'rb-project-trust-dialog');
  descendants(dialog).find(item => item.textContent === "Don't Open").click();
  assert.equal((await pending).status, 'cancelled');
  assert.deepEqual(calls, []);

  pending = workbench.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
    { path: 'C:\\Projects\\maven-two' });
  await flush();
  dialog = descendants(workbench.root).find(item => item.className === 'rb-project-trust-dialog');
  descendants(dialog).find(item => item.textContent === 'Preview in Safe Mode').click();
  assert.equal((await pending).status, 'safe-mode');
  assert.deepEqual(calls, [['C:\\Projects\\maven-two', false]]);
});

test('DataGrip Connect trust dialog uses connection wording and requires effective trust', async () => {
  let trusted = false;
  const calls = [];
  const workbench = createWorkbench('datagrip', false, 0, [], {
    trustService: {
      async setUrisTrust(uris, value) { calls.push([uris[0].fsPath, value]); trusted = value; },
      async getUriTrustInfo(uri) { return { uri, trusted }; },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const path = 'C:\\Projects\\database-app';
  let pending = workbench.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
    { path, purpose: 'database' });
  await flush();
  let dialog = descendants(workbench.root).find(item => item.className === 'rb-project-trust-dialog');
  assert.equal(dialog.attributes.get('aria-label'), "Trust Project 'database-app' to Connect?");
  assert.ok(descendants(dialog).some(item => String(item.textContent || '').includes('startup scripts')));
  assert.ok(descendants(dialog).some(item => item.textContent === 'Stay in Safe Mode'));
  descendants(dialog).find(item => item.textContent === 'Cancel').click();
  assert.equal((await pending).status, 'cancelled');
  assert.deepEqual(calls, []);

  pending = workbench.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
    { path, purpose: 'database' });
  await flush();
  dialog = descendants(workbench.root).find(item => item.className === 'rb-project-trust-dialog');
  descendants(dialog).find(item => item.textContent === 'Trust Project').click();
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), { status: 'trusted', path });
  assert.deepEqual(calls, [[path, true]]);
});

test('DataGrip clone verifies an already reviewed trust choice without a second dialog', async () => {
  const workbench = createWorkbench('datagrip', false, 0, [], {
    trustService: {
      async setUrisTrust() { throw Error('verification must not change trust'); },
      async getUriTrustInfo(uri) { return { uri, trusted: uri.fsPath.endsWith('trusted') }; },
    },
  });
  const safe = await workbench.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
    { path: 'C:\\Projects\\preview', verifyOnly: true });
  const trusted = await workbench.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
    { path: 'C:\\Projects\\trusted', verifyOnly: true });
  assert.deepEqual(JSON.parse(JSON.stringify(safe)), { status: 'safe-mode', path: 'C:\\Projects\\preview' });
  assert.deepEqual(JSON.parse(JSON.stringify(trusted)), { status: 'trusted', path: 'C:\\Projects\\trusted' });
  assert.equal(workbench.root.querySelector('.rb-project-trust-dialog'), undefined);
});

test('Open Project trust dialog keeps the project closed if a parent remains trusted in Safe Mode', async () => {
  let checks = 0;
  const workbench = createWorkbench('intellij', false, 0, [], {
    trustService: {
      async setUrisTrust() {},
      async getUriTrustInfo(uri) { return { uri, trusted: ++checks > 1 }; },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const pending = workbench.commands.executeCommand('rocketbrain.desktop.projectTrustDialog',
    { path: 'C:\\Projects\\maven-three' });
  await flush();
  const dialog = descendants(workbench.root).find(item => item.className === 'rb-project-trust-dialog');
  descendants(dialog).find(item => item.textContent === 'Preview in Safe Mode').click();
  await flush();
  assert.ok(descendants(dialog).some(item =>
    String(item.textContent || '').includes('Safe Mode is unavailable')));
  descendants(dialog).find(item => item.textContent === "Don't Open").click();
  assert.equal((await pending).status, 'cancelled');
});

test('Clone Safe Mode refuses to open when parent trust keeps the cloned folder trusted', async () => {
  const trustEvents = [];
  const workbench = createWorkbench('intellij', false, 0, [], {
    externalCommands: {
      'rocketbrain.cloneStatus': () => ({ status: 'running' }),
      'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination: 'C:\\Projects\\sample', opened: false }),
      'rocketbrain.openClonedProject': () => ({ status: 'opening' }),
    },
    trustService: {
      async setUrisTrust(uris, trusted) { trustEvents.push(['set', uris[0].fsPath, trusted]); },
      async getUriTrustInfo(uri) { trustEvents.push(['check', uri.fsPath]); return { uri, trusted: true }; },
    },
  });
  const { dialog, action, descendants } = await completeSyntheticClone(workbench);
  action('Preview in Safe Mode').click();
  await flush();
  assert.deepEqual(trustEvents, [['set', 'C:\\Projects\\sample', false], ['check', 'C:\\Projects\\sample']]);
  assert.equal(workbench.events.some(event => event[1] === 'rocketbrain.openClonedProject'), false);
  const message = descendants(dialog).find(element => element.className === 'rb-clone-status');
  assert.match(message.textContent, /Safe Mode is unavailable/);
});

test('Clone passes Safe Mode to project opening only after effective untrusted status', async () => {
  const workbench = createWorkbench('intellij', false, 0, [], {
    externalCommands: {
      'rocketbrain.cloneStatus': () => ({ status: 'running' }),
      'rocketbrain.cloneRepository': () => ({ status: 'cloned', destination: 'C:\\Projects\\sample', opened: false }),
      'rocketbrain.openClonedProject': () => ({ status: 'opening' }),
    },
    trustService: {
      async setUrisTrust() {},
      async getUriTrustInfo(uri) { return { uri, trusted: false }; },
    },
  });
  const { action } = await completeSyntheticClone(workbench);
  action('Preview in Safe Mode').click();
  await flush();
  const opened = workbench.events.find(event => event[1] === 'rocketbrain.openClonedProject');
  assert.ok(opened);
  assert.equal(opened[2].safeMode, true);
});

test('Home stays hidden in Database mode and when a projectless editor is open', async () => {
  const database = createWorkbench('datagrip', false, 0);
  assert.equal(database.homeSidebar.hidden, true);
  assert.equal(database.homeEditor.hidden, true);
  assert.equal(database.databaseHomeEditor.hidden, false);
  const actions = database.databaseHomeEditor.querySelector('.rb-database-home-actions').children;
  assert.deepEqual(actions.map(action => action.attributes.get('aria-label')),
    ['New Agent Session', 'New Data Source', 'Online Help']);
  assert.equal(actions[0].disabled, true);
  assert.equal(actions[2].disabled, true);
  const newDataSource = actions[1];
  assert.equal(newDataSource.attributes.get('aria-label'), 'New Data Source');
  assert.equal(newDataSource.disabled, false);
  assert.equal(database.databaseHomeEditor.querySelector('.rb-database-home-tour').children[0].textContent,
    'Take a Quick Tour');
  assert.deepEqual(database.databaseHomeEditor.querySelector('.rb-database-home-footer').children
    .map(action => action.attributes.get('aria-label')), ['Plugins', 'Theme', 'Keymap']);
  const file = createWorkbench('intellij', false, 0, [], { activeEditor: { resource: { scheme: 'file' } } });
  assert.equal(file.homeSidebar.hidden, true);
  assert.equal(file.homeEditor.hidden, true);
  assert.equal(file.databaseHomeEditor.hidden, true);
});

test('Database Home keeps its observed center and footer entries connected to settings and theme', async () => {
  const plugins = createWorkbench('datagrip', false, 0);
  const footer = plugins.databaseHomeEditor.querySelector('.rb-database-home-footer').children;
  assert.equal(footer[1].disabled, false);
  assert.equal(plugins.databaseHomeEditor.querySelector('.rb-database-home-tour').children[2].disabled, true);
  footer[0].click(); await flush();
  assert.ok(plugins.events.some(event => event[1] === 'rocketbrain.desktop.settingsDialog' &&
    event[2]?.page === 'plugins'));
  assert.ok(plugins.root.querySelector('.rb-settings-backdrop'));

  const theme = createWorkbench('datagrip', false, 0);
  theme.databaseHomeEditor.querySelector('.rb-database-home-footer').children[1].click(); await flush();
  assert.ok(theme.events.some(event => event[0] === 'command' && event[1] === 'workbench.action.selectTheme'));

  const keymap = createWorkbench('datagrip', false, 0);
  keymap.databaseHomeEditor.querySelector('.rb-database-home-footer').children[2].click(); await flush();
  assert.ok(keymap.events.some(event => event[1] === 'rocketbrain.desktop.settingsDialog' &&
    event[2]?.page === 'keymap'));
  assert.ok(keymap.root.querySelector('.rb-settings-backdrop'));
});

test('File Data Sources and the Windows settings chord route to the central dialog', async () => {
  let session;
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager);
      return { sessionId: 'file-route-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const menuRows = id => workbench.menus.filter(row => (row.id?.id ?? row.id) === id);
  assert.ok(menuRows('RocketbrainFileNewMenu').some(row =>
    row.item.command?.id === 'rocketbrain.desktop.newDataSourceDialog'));
  assert.ok(menuRows('file').some(row => row.item.command?.id === 'rocketbrain.desktop.dataSourcesDialog'));
  const key = require('../package.json').contributes.keybindings.find(binding =>
    binding.command === 'rocketbrain.desktop.dataSourcesDialog');
  assert.equal(key.key, 'ctrl+alt+shift+s');
  assert.match(key.when, /rocketbrain\.workspaceMode == datagrip/);
  assert.match(key.when, /!\(listFocus && \(focusedView == rocketbrain\.databases \|\| focusedView == rocketbrain\.connections\) && rocketbrain\.connections\.sourceSelected\)/);
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog');
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.connections.dialogOpen'));
  const close = dataSourcesBackdrop(workbench)
    .children[0].children[0].children[1];
  close.click(); await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.connections.dialogOpen' &&
    event[2]?.startAdd === true));
});

test('DataGrip Paste Data Source opens a review draft in Data Sources and Drivers', async () => {
  let session;
  const saved = [];
  const manager = { list: () => saved, async test() {},
    async save() { assert.fail('Opening review must not save.'); }, async remove() {} };
  const copied = parseDataSourceSnippet('<data-source source="LOCAL" name="Orders" ' +
    'uuid="00000000-0000-4000-8000-000000000143"><driver-ref>mysql.8</driver-ref>' +
    '<jdbc-url>jdbc:mysql://localhost:3306/orders</jdbc-url><user-name>dev</user-name></data-source>');
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      assert.equal(options.importFromClipboard, true);
      session = createDataSourceDialogSession(manager, { clipboardProfile: copied });
      return { sessionId: 'clipboard-review', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.importDataSourceFromClipboard');
  const backdrop = dataSourcesBackdrop(workbench);
  assert.ok(backdrop);
  const content = backdrop.children[0].querySelector('.rb-datasources-body').children[2];
  assert.match(content.children.map(child => child.textContent).join(' '), /Review the imported connection settings/);
  assert.equal(session.snapshot().selected.profile.name, 'Orders');
  assert.equal(saved.length, 0);
  backdrop.children[0].children[0].children[1].click();
  await flush();
  assert.equal(saved.length, 0);
});

test('Invalidate Caches dialog keeps Cancel, Just Restart, and current-project Java cache review separate', async () => {
  const calls = [];
  let invalidation = { status: 'failed', message: 'Temporary review failure' };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.recovery.invalidateAndRestart': () => { calls.push('invalidate'); return invalidation; },
    'rocketbrain.recovery.justRestart': () => { calls.push('restart'); return { status: 'scheduled' }; }
  } });
  const fileItems = workbench.menus.filter(row => (row.id?.id ?? row.id) === 'file');
  assert.ok(fileItems.some(row => row.item.submenu?.id === 'RocketbrainCacheRecoveryMenu'));
  assert.ok(fileItems.some(row => row.item.command?.id === 'rocketbrain.recovery.invalidateCaches'));
  assert.ok(workbench.menus.some(row => (row.id?.id ?? row.id) === 'RocketbrainCacheRecoveryMenu' &&
    row.item.command?.id === 'rocketbrain.recovery.repairIde'));
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-cache-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.invalidateCachesDialog');
  assert.equal(dialog().attributes.get('aria-modal'), 'true');
  assert.equal(descendants(dialog()).filter(child => child.tag === 'input' && child.disabled).length, 3);
  assert.notEqual(button('Invalidate and Restart').disabled, true);
  assert.equal(button('Rebuild Java Index and Restart'), undefined);
  assert.ok(descendants(dialog()).some(child => String(child.textContent).includes('only this project’s main Rocketbrain Java index')));
  button('Cancel').click();
  assert.equal(dialog(), undefined);
  assert.deepEqual(calls, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.invalidateCachesDialog');
  button('Invalidate and Restart').click(); await flush();
  assert.deepEqual(calls, ['invalidate']);
  assert.ok(dialog(), 'failed review keeps the dialog open and reports its status');
  assert.ok(descendants(dialog()).some(child => String(child.textContent).includes('Temporary review failure')));
  button('Just Restart').click(); await flush();
  assert.deepEqual(calls, ['invalidate', 'restart']);
  assert.equal(dialog(), undefined);
  await workbench.commands.executeCommand('rocketbrain.desktop.invalidateCachesDialog');
  invalidation = { status: 'scheduled' };
  button('Invalidate and Restart').click(); await flush();
  assert.deepEqual(calls, ['invalidate', 'restart', 'invalidate']);
  assert.equal(dialog(), undefined);
});

test('Invalidate Caches restart failure leaves the dialog and recovery choices available', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.recovery.justRestart': () => { throw Error('mock restart failure'); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-cache-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.invalidateCachesDialog');
  button('Just Restart').click(); await flush();
  assert.ok(dialog());
  assert.ok(descendants(dialog()).some(child => String(child.textContent).includes('mock restart failure')));
  assert.notEqual(button('Invalidate and Restart').disabled, true);
  button('Cancel').click();
  assert.equal(dialog(), undefined);
});

test('DataGrip File menu opens a scoped cache dialog and restart keeps cancellation separate', async () => {
  const calls = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.projectAnalysis.invalidateAndRestart': () => {
      calls.push('invalidate'); return { status: 'scheduled' };
    },
    'workbench.action.reloadWindow': () => { calls.push('restart'); }
  } });
  const fileItems = workbench.menus.filter(row => (row.id?.id ?? row.id) === 'file');
  assert.ok(fileItems.some(row => row.item.command?.id === 'rocketbrain.desktop.invalidateCachesDialog'));
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-cache-backdrop')?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.invalidateCachesDialog');
  assert.ok(descendants(dialog()).some(child => String(child.textContent).includes('SQL source analysis')));
  button('Cancel').click();
  assert.deepEqual(calls, []);
  await workbench.commands.executeCommand('rocketbrain.desktop.invalidateCachesDialog');
  button('Invalidate and Restart').click(); await flush();
  assert.deepEqual(calls, ['invalidate']);
  assert.equal(dialog(), undefined);
  await workbench.commands.executeCommand('rocketbrain.desktop.invalidateCachesDialog');
  button('Just Restart').click(); await flush();
  assert.deepEqual(calls, ['invalidate', 'restart']);
  assert.equal(dialog(), undefined);
});

test('Java project analysis status opens Processes and updates only safe phase labels', async t => {
  let snapshot = { phase: 'scanning', active: true, percent: 35,
    label: 'secret-token C:\\private\\Source.java' };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.projectAnalysis.snapshot': () => snapshot,
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-processes-backdrop')?.children[0];
  const find = className => descendants(dialog()).find(child => child.className.split(/\s+/).includes(className));
  t.after(() => {
    if (dialog()) descendants(dialog()).find(child => child.tag === 'button' && child.textContent === 'Close')?.click();
  });
  await workbench.commands.executeCommand('rocketbrain.desktop.projectAnalysisDialog');
  await flush();
  assert.equal(dialog().attributes.get('aria-label'), 'Processes');
  assert.equal(find('rb-processes-task').textContent, 'Scanning files · 35%');
  assert.equal(find('rb-processes-progress').attributes.get('aria-valuenow'), '35');
  assert.equal(find('rb-processes-pause').hidden, true);
  assert.doesNotMatch(descendants(dialog()).map(child => child.textContent || '').join(' '),
    /secret-token|private/);
  snapshot = { phase: 'analyzing', active: true, percent: 70 };
  await new Promise(resolve => setTimeout(resolve, 760));
  assert.equal(find('rb-processes-task').textContent, 'Analyzing project to enable smart features · 70%');
  assert.equal(find('rb-processes-pause').disabled, true);
  snapshot = { phase: 'ready', active: false, percent: null };
  await new Promise(resolve => setTimeout(resolve, 760));
  assert.equal(find('rb-processes-task').textContent, 'No background processes');
  assert.equal(find('rb-processes-progress').hidden, true);
  const close = descendants(dialog()).find(child => child.tag === 'button' && child.textContent === 'Close');
  close.click();
  assert.equal(dialog(), undefined);
});

test('DataGrip Processes exposes real SQL analysis pause and resume without showing source paths', async t => {
  let snapshot = { phase: 'analyzing', active: true, percent: 40,
    canPause: true, canResume: false, privatePath: 'C:\\private\\token.sql' };
  const actions = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { externalCommands: {
    'rocketbrain.db.projectAnalysis.snapshot': () => snapshot,
    'rocketbrain.db.projectAnalysis.pause': () => {
      actions.push('pause'); snapshot = { phase: 'paused', active: true, percent: 40,
        canPause: false, canResume: true }; return true;
    },
    'rocketbrain.db.projectAnalysis.resume': () => {
      actions.push('resume'); snapshot = { phase: 'analyzing', active: true, percent: 40,
        canPause: true, canResume: false }; return true;
    }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-processes-backdrop')?.children[0];
  const button = text => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === text);
  t.after(() => { if (dialog()) button('Close')?.click(); });
  await workbench.commands.executeCommand('rocketbrain.desktop.projectAnalysisDialog');
  await flush();
  assert.equal(dialog().attributes.get('aria-label'), 'Processes');
  assert.equal(button('Pause').disabled, false);
  assert.ok(descendants(dialog()).some(child => child.textContent ===
    'Analyzing project to enable smart features · 40%'));
  button('Pause').click(); await flush();
  assert.deepEqual(actions, ['pause']);
  assert.equal(button('Resume').disabled, false);
  button('Resume').click(); await flush();
  assert.deepEqual(actions, ['pause', 'resume']);
  assert.equal(button('Pause').disabled, false);
  assert.doesNotMatch(descendants(dialog()).map(child => child.textContent || '').join(' '), /private|token\.sql/);
  button('Close').click();
  assert.equal(dialog(), undefined);
});

test('Data Sources offers separate PostgreSQL and SQLite setup without discarding pending drafts', async () => {
  const calls = [];
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine });
      return { sessionId: 'provider-handoff-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.jdbc.addDriver'(kind) { calls.push(['jdbc', kind]); },
    'rocketbrain.sqlite.open'() { calls.push(['sqlite']); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  assert.equal(button('PostgreSQL').disabled, false);
  button('PostgreSQL').click(); await flush();
  assert.ok(button('Open PostgreSQL setup'));
  assert.equal(button('Test Connection').disabled, true);
  button('Open PostgreSQL setup').click(); await flush(); await flush();
  assert.deepEqual(calls, [['jdbc', 'PostgreSQL']]);
  assert.equal(dialog(), undefined);

  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('SQLite').click(); await flush();
  button('Open SQLite setup').click(); await flush(); await flush();
  assert.deepEqual(calls, [['jdbc', 'PostgreSQL'], ['sqlite']]);
  assert.equal(dialog(), undefined);

  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('MySQL').click(); await flush();
  descendants(dialog()).find(child => child.attributes.get('aria-label') === 'Add data source').click();
  await flush();
  button('SQLite').click(); await flush();
  button('Open SQLite setup').click(); await flush(); await flush();
  assert.equal(dialog() !== undefined, true);
  assert.equal(calls.length, 2);
  assert.ok(descendants(dialog()).some(child => String(child.textContent || '').includes('Apply or cancel pending')));
  button('Cancel').click(); await flush();
});

test('SQLite central dialog chooses an existing file, tests without saving, and discards or applies', async () => {
  const file = 'C:\\owned\\fixture.sqlite';
  const saved = new Map();
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const sqlite = { list: () => [...saved.values()].map(row => structuredClone(row)), normalize: value => value,
    async test({ profile }) { assert.equal(profile.file, file);
      return { database: 'main', serverVersion: '3.46.1' }; },
    async save({ profile }) { const row = { id: profile.id, profile: structuredClone(profile),
      revision: String(saved.size + 1), engine: 'sqlite', hasSavedPassword: false };
      saved.set(row.id, row); return row; }, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine,
        selectedId: options?.selectedId, sqliteAdapter: sqlite });
      return { sessionId: 'sqlite-central-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.connections.sqlitePickFile'() { return file; }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);

  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('SQLite').click(); await flush();
  assert.equal(session.snapshot().selected.engine, 'sqlite');
  assert.equal(input('Driver').value, 'SQLite');
  assert.equal(input('Host'), undefined);
  assert.equal(input('File').value, '');
  assert.equal(button('URL only').disabled, true);
  button('Choose File…').click(); await flush(); await flush();
  assert.equal(input('File').value, file);
  assert.equal(input('URL').value, 'jdbc:sqlite:' + file);
  button('Cancel').click(); await flush();
  assert.equal(saved.size, 0);

  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('SQLite').click(); await flush();
  button('Choose File…').click(); await flush(); await flush();
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.test.ok, true);
  assert.equal(saved.size, 0);
  button('Apply').click(); await flush(); await flush();
  assert.equal(saved.size, 1);
  assert.equal(input('File').value, file);
  button('Close').click(); await flush();
});

test('DuckDB central dialog saves a CLI file source and opens its query after closing the modal', async () => {
  const client = 'C:\\tools\\duckdb.exe', file = 'C:\\owned\\fixture.duckdb';
  const saved = new Map(), opened = [];
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const adapter = { list: () => [...saved.values()].map(row => structuredClone(row)), normalize: value => value,
    async test({ profile }) { assert.equal(profile.client, client); assert.equal(profile.file, file);
      return { database: 'fixture', serverVersion: '1.5.6' }; },
    async save({ profile }) { const row = { id: profile.id, profile: structuredClone(profile),
      revision: 'revision-1', engine: 'duckdb', hasSavedPassword: false };
      saved.set(row.id, row); return row; }, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine, duckDbAdapter: adapter });
      return { sessionId: 'duckdb-central-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.connections.duckDbPickClient'() { return client; },
    'rocketbrain.connections.duckDbPickFile'() { return file; },
    'rocketbrain.duckdb.openSavedQuery'(target) { opened.push(target); return 'duckdb-editor'; }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('DuckDB').click(); await flush();
  assert.equal(input('Driver').value, 'DuckDB');
  assert.equal(button('Open Read-Only Query').disabled, true);
  button('Choose CLI…').click(); await flush(); await flush();
  button('Choose File…').click(); await flush(); await flush();
  assert.equal(input('DuckDB CLI').value, client);
  assert.equal(input('File').value, file);
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.test.ok, true);
  button('Apply').click(); await flush(); await flush();
  assert.equal(saved.size, 1);
  assert.equal(button('Open Read-Only Query').disabled, false);
  button('Open Read-Only Query').click(); await flush(); await flush();
  assert.equal(dialog(), undefined);
  assert.equal(opened.length, 1);
  assert.equal(opened[0].profileId, [...saved.keys()][0]);
  assert.equal(opened[0].revision, 'revision-1');
});

test('DuckDB central dialog switches between file, memory and local URL fields', async () => {
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const adapter = { list: () => [], normalize: value => value,
    async test({ profile }) { return { database: profile.connectionType, serverVersion: '1.5.6' }; } };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine, duckDbAdapter: adapter });
      return { sessionId: 'duckdb-mode-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('DuckDB').click(); await flush();
  assert.equal(input('File').value, '');
  assert.equal(button('default').attributes.get('aria-pressed'), 'true');
  button('In-memory').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.connectionType, 'in-memory');
  assert.equal(input('File'), undefined);
  assert.equal(input('URL'), undefined);
  assert.equal(button('In-memory').attributes.get('aria-pressed'), 'true');
  button('URL only').click(); await flush(); await flush();
  assert.equal(input('URL').value, 'jdbc:duckdb:');
  assert.equal(input('File'), undefined);
  input('URL').value = 'jdbc:duckdb:C:\\owned\\fixture.duckdb';
  input('URL').listeners.get('input')();
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.test.database, 'url-only');
  button('default').click(); await flush(); await flush();
  assert.equal(input('File').value, '');
  assert.equal(input('URL'), undefined);
  button('Cancel').click(); await flush();
});

test('PostgreSQL with a JDBC adapter stays in Data Sources and exposes driver selection in Advanced', async () => {
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const stored = new Map();
  const jdbc = { list: () => [...stored.values()].map(row => structuredClone(row)), normalize: value => value,
    async test({ profile, password }) { assert.equal(password, 'temporary');
      return { database: profile.database, serverVersion: '17.0' }; },
    async save({ profile, password, rememberPassword }) {
      assert.equal(password, 'temporary'); assert.equal(rememberPassword, true);
      const row = { id: profile.id, profile: structuredClone(profile),
      revision: 1, engine: 'postgresql', hasSavedPassword: true };
      stored.set(row.id, row); return row; }, async remove() {} };
  let session, legacyOpened = false;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine, jdbcAdapter: jdbc });
      return { sessionId: 'postgres-central-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.jdbc.dialogPickDriverJar'() { return 'C:\\drivers\\postgresql.jar'; },
    'rocketbrain.jdbc.addDriver'() { legacyOpened = true; }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('PostgreSQL').click(); await flush();
  assert.ok(dialog());
  assert.equal(legacyOpened, false);
  assert.equal(session.snapshot().selected.engine, 'postgresql');
  assert.equal(session.snapshot().selected.profile.port, 5432);
  const body = dialog().querySelector('.rb-datasources-body');
  assert.deepEqual(body.children.map(child => child.className),
    ['rb-datasources-rail', 'rb-datasources-sidebar', 'rb-datasources-content']);
  assert.equal(body.children[1].children.at(-1).className, 'rb-datasources-problems');
  assert.equal(input('Name').parentElement.classList.contains('rb-datasources-top-name'), true);
  assert.equal(input('Color').disabled, true);
  assert.equal(button('Add comment').disabled, true);
  assert.equal(button('Save as Template').disabled, true);
  assert.equal(input('Driver').disabled, true);
  assert.equal(input('Authentication').disabled, true);
  assert.equal(input('Save password').disabled, undefined);
  assert.deepEqual(input('Save password').children.map(child => child.attributes.get('value')),
    ['never', 'forSession', 'untilRestart', 'forever']);
  assert.equal(input('Save password').children.every(child => child.disabled === false), true);
  assert.equal(input('URL').readOnly, true);
  assert.equal(button('Test Connection').parentElement.className, 'rb-datasources-test-action');
  assert.deepEqual(descendants(dialog()).find(child => child.className === 'rb-clone-actions').children.map(child => child.textContent),
    ['OK', 'Cancel', 'Apply']);
  assert.equal(button('Test Connection').disabled, false);
  button('URL only').click(); await flush();
  assert.equal(session.snapshot().selected.profile.connectionType, 'url-only');
  assert.equal(input('URL').readOnly, false);
  assert.equal(input('Host').disabled, true);
  assert.equal(input('Port').disabled, true);
  assert.equal(input('Database').disabled, true);
  input('URL').value = 'jdbc:postgresql://127.0.0.1:5432/reports';
  input('URL').listeners.get('input')();
  button('default').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.connectionType, 'default');
  assert.equal(session.snapshot().selected.profile.database, 'reports');
  assert.equal(input('URL').readOnly, true);
  button('Advanced').click(); await flush();
  assert.ok(descendants(dialog()).some(child => child.attributes.get('aria-label') === 'Driver JAR'));
  button('Choose local JAR...').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.jar, 'C:\\drivers\\postgresql.jar');
  button('General').click(); await flush();
  input('User').value = 'reader'; input('User').listeners.get('input')();
  input('Password').value = 'temporary'; input('Password').listeners.get('input')();
  input('Save password').value = 'forever'; input('Save password').listeners.get('change')();
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.test.ok, true);
  assert.equal(stored.size, 0);
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 1);
  assert.equal(session.snapshot().selected.hasSavedPassword, true);
  assert.equal(JSON.stringify([...stored.values()]).includes('temporary'), false);
  assert.equal(button('Apply').disabled, true);
  button('Close').click(); await flush();
  assert.equal(dialog(), undefined);
});

test('SQL Server Default dialog places host, authentication, database and local JAR in the central flow', async () => {
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const stored = new Map();
  const sqlServer = { list: () => [...stored.values()].map(row => structuredClone(row)), normalize: value => value,
    async test({ profile, password }) {
      assert.equal(profile.host, 'db.example.org');
      assert.equal(profile.instance, 'SQLEXPRESS');
      assert.equal(password, 'one-time');
      return { database: profile.database, serverVersion: '16.0' };
    },
    async save({ profile, rememberPassword }) {
      assert.equal(rememberPassword, false);
      const row = { id: profile.id, profile: structuredClone(profile),
        revision: 'revision-1', engine: 'sqlserver', hasSavedPassword: false };
      stored.set(row.id, row); return row;
    }, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine, sqlServerAdapter: sqlServer });
      return { sessionId: 'sqlserver-central-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) {
      if (request.action === 'apply' || request.action === 'ok') {
        assert.equal(Object.keys(request.credentialsById).length, 1);
        assert.equal(request.credentialsById[session.snapshot().selectedId].password, 'one-time');
      }
      return session.dispatch(request);
    },
    'rocketbrain.connections.sqlServerPickDriverJar'() { return 'C:\\drivers\\mssql-jdbc.jar'; }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('Microsoft SQL Server').click(); await flush();
  assert.equal(session.snapshot().selected.engine, 'sqlserver');
  assert.equal(input('Driver').value, 'Microsoft SQL Server');
  assert.equal(input('Host').value, 'localhost');
  assert.equal(input('Port').value, '1433');
  assert.equal(input('Instance').value, '');
  assert.equal(input('Authentication').value, 'user-password');
  assert.equal(input('Save').value, 'never');
  assert.equal(input('URL').readOnly, true);
  assert.equal(button('URL only').disabled, true);
  button('Advanced').click(); await flush();
  button('Choose local JAR...').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.jar, 'C:\\drivers\\mssql-jdbc.jar');
  button('General').click(); await flush();
  for (const [label, value] of [['Host', 'db.example.org'], ['Instance', 'SQLEXPRESS'],
    ['User', 'reader'], ['Database', 'app'],
    ['Password', 'one-time']]) {
    input(label).value = value; input(label).listeners.get('input')();
  }
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.test.ok, true);
  assert.equal(stored.size, 0);
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 1);
  assert.equal(JSON.stringify([...stored.values()]).includes('one-time'), false);
  button('Close').click(); await flush();
});

test('HSQLDB central dialog exposes Local and Remote, tests a server and discards unsaved file changes', async () => {
  const { hsqldbProfile, hsqldbJdbcUrl } = require('../src/db/hsqldb-jdbc-route');
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const stored = new Map(), calls = [];
  const hsqldbAdapter = { list: () => [...stored.values()].map(row => structuredClone(row)),
    normalize: hsqldbProfile,
    async test({ profile, password }) {
      calls.push(['test', hsqldbJdbcUrl(profile), password]);
      return { database: profile.database, serverVersion: '2.7.4' };
    },
    async save({ profile, rememberPassword }) {
      assert.equal(rememberPassword, false);
      const row = { id: profile.id, profile: hsqldbProfile(profile), revision: 'saved',
        engine: 'hsqldb', hasSavedPassword: false };
      stored.set(row.id, row); return row;
    }, async remove() {} };
  let session;
  const jar = require('node:path').resolve('approved-hsqldb.jar');
  const folder = require('node:path').resolve('fixture');
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine, hsqldbAdapter });
      return { sessionId: 'hsqldb-central-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.connections.hsqldbPickDriverJar'() { return jar; },
    'rocketbrain.connections.hsqldbPickDirectory'() { return folder; }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('HSQLDB').click(); await flush();
  assert.equal(session.snapshot().selected.engine, 'hsqldb');
  assert.equal(input('Driver').value, 'HSQLDB (Remote)');
  assert.equal(input('Port').value, '9001');
  assert.equal(button('URL only').disabled, true);
  assert.equal(input('URL').readOnly, true);
  button('Advanced').click(); await flush();
  button('Choose local JAR...').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.jar, jar);
  button('General').click(); await flush();
  for (const [label, value] of [['Host', '127.0.0.1'], ['Database', 'test'], ['Password', 'transient']]) {
    input(label).value = value; input(label).listeners.get('input')();
  }
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.test.ok, true);
  assert.equal(stored.size, 0);
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 1);
  assert.equal(JSON.stringify([...stored.values()]).includes('transient'), false);
  const driver = input('Driver'); driver.value = 'HSQLDB (Local)'; driver.listeners.get('change')();
  await flush(); await flush();
  assert.equal(input('Driver').value, 'HSQLDB (Local)');
  assert.equal(button('In-memory').disabled, true);
  button('Choose directory…').click(); await flush(); await flush();
  assert.equal(input('Path').value, folder);
  button('Cancel').click(); await flush();
  assert.equal([...stored.values()][0].profile.connectionType, 'remote');
  assert.equal(calls[0][1], 'jdbc:hsqldb:hsql://127.0.0.1:9001/test');
});

test('Oracle central dialog switches SID and Service name fields, tests, applies, and cancels drafts', async () => {
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const stored = new Map(), passwords = [];
  const oracle = { list: () => [...stored.values()].map(row => structuredClone(row)), normalize: value => value,
    async test({ profile, password }) { passwords.push(password);
      assert.equal(profile.connectionType, 'service'); return { database: profile.service, serverVersion: '23' }; },
    async save({ profile }) { const row = { id: profile.id, profile: structuredClone(profile),
      revision: 'reviewed', engine: 'oracle', hasSavedPassword: false };
      stored.set(row.id, row); return row; }, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine, oracleAdapter: oracle });
      return { sessionId: 'oracle-central-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.connections.oraclePickDriverJar'() { return 'C:\\drivers\\ojdbc.jar'; }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('Oracle').click(); await flush();
  assert.equal(session.snapshot().selected.engine, 'oracle');
  assert.equal(input('SID').value, 'ORCL');
  assert.equal(input('Service'), undefined);
  assert.equal(input('Port').value, '1521');
  assert.equal(button('TNS').disabled, true);
  assert.equal(button('URL only').disabled, true);
  assert.equal(input('Authentication').disabled, true);
  assert.equal(input('URL').readOnly, true);
  button('Service name').click(); await flush();
  assert.equal(input('SID'), undefined);
  input('Service').value = 'app.example.test'; input('Service').listeners.get('input')();
  input('User').value = 'developer'; input('User').listeners.get('input')();
  input('Password').value = 'temporary'; input('Password').listeners.get('input')();
  button('Advanced').click(); await flush();
  button('Choose local JAR...').click(); await flush(); await flush();
  assert.equal(input('Driver JAR').value, 'C:\\drivers\\ojdbc.jar');
  button('General').click(); await flush();
  assert.equal(input('URL').value, 'jdbc:oracle:thin:@//127.0.0.1:1521/app.example.test');
  button('Test Connection').click(); await flush(); await flush();
  assert.deepEqual(passwords, ['temporary']);
  assert.equal(stored.size, 0);
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 1);
  assert.equal(JSON.stringify([...stored.values()]).includes('temporary'), false);
  button('Close').click(); await flush();

  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('Oracle').click(); await flush();
  button('Cancel').click(); await flush();
  assert.equal(stored.size, 1);
});

test('All Data Sources preserves observed Complete 31 and Other 23 menu rows', async () => {
  const calls = [];
  const overlay = JSON.parse(fs.readFileSync(path.join(__dirname,
    '../docs/datagrip-provider-menu-overlay-20261203.json'), 'utf8'));
  const observed = overlay.entries;
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const jdbc = { list: () => [], normalize: value => value, async test() {}, async save() {}, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.homeState'() { return { hasProfiles: false, providers: [
      { id: 'pg', name: 'PostgreSQL', referenceTier: 'complete', available: true },
      { id: 'oracle', name: 'Oracle', referenceTier: 'complete', available: false },
      { id: 'mysql', name: 'MySQL', referenceTier: 'complete', available: true },
      { id: 'athena', name: 'Amazon Athena', referenceTier: 'basic', available: true,
        rocketbrainDialogStatus: 'user-jdbc-entry' },
      { id: 'trino', name: 'Trino', referenceTier: 'basic', available: false }
    ] }; },
    'rocketbrain.connections.dialogOpen'(options) {
      calls.push(options);
      session = createDataSourceDialogSession(manager, { engine: options?.engine, jdbcAdapter: jdbc,
        driverAdapter: { list: () => [], normalize() {}, async test() {}, async save() {} },
        customJdbcAdapter: { list: () => [], normalize() {}, async test() {}, async save() {}, async open() {} } });
      return { sessionId: 'provider-menu-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const backdrop = () => workbench.root.children.find(child => child.className === 'rb-datasources-menu-backdrop');
  const popup = () => backdrop()?.children[0];
  const key = value => popup().listeners.get('keydown')({ key: value, preventDefault() {}, stopPropagation() {} });
  await workbench.commands.executeCommand('rocketbrain.desktop.allDataSourcesMenu');
  assert.equal(popup().attributes.get('aria-label'), 'All Data Sources');
  const complete = popup().children[0].children.slice(1);
  assert.deepEqual(complete.map(item => item.dataset.menuLabel), observed.map(item => item.menuLabel));
  assert.equal(complete.length, 31);
  assert.deepEqual(complete.map(item => item.textContent), observed.map(item => item.menuLabel));
  assert.equal(complete.find(item => item.dataset.menuLabel === 'Oracle').disabled, true);
  assert.equal(complete.find(item => item.dataset.menuLabel === 'Amazon Aurora MySQL').disabled, true,
    'A MySQL adapter alone does not make the Aurora variant available');
  assert.equal(popup().children[1].textContent, 'Other');
  assert.equal(popup().children[1].attributes.get('aria-haspopup'), 'menu');
  assert.equal(popup().children.some(child => child.textContent === 'Basic Support'), false);
  popup().children[1].click();
  assert.equal(backdrop().children[1].attributes.get('aria-label'), 'Other');
  assert.equal(backdrop().children[1].style.width, '174px');
  assert.deepEqual(backdrop().children[1].children[0].children.slice(1).map(item => item.dataset.menuLabel),
    overlay.otherEntries.map(item => item.menuLabel));
  assert.equal(backdrop().children[1].children[0].children.length - 1, 23);
  assert.equal(backdrop().children[1].children[0].children[11].disabled, true,
    'InfluxDB is a menu-only entry until its connection contract is observed');
  backdrop().listeners.get('keydown')({ key: 'ArrowLeft', target: backdrop().children[1],
    preventDefault() {}, stopPropagation() {} });
  assert.equal(backdrop().children.length, 1);
  assert.equal(popup().children[1].attributes.get('aria-expanded'), 'false');
  key('ArrowRight');
  assert.equal(backdrop().children[1].attributes.get('aria-label'), 'Other');
  backdrop().listeners.get('keydown')({ key: 'Escape', target: backdrop().children[1],
    preventDefault() {}, stopPropagation() {} });
  assert.equal(popup().children[1].attributes.get('aria-expanded'), 'false');
  key('Escape');
  assert.equal(popup(), undefined);
  assert.equal(calls.length, 0);
  await workbench.commands.executeCommand('rocketbrain.desktop.allDataSourcesMenu');
  key('ArrowDown'); key('ArrowDown'); key('Enter'); await flush();
  assert.equal(popup(), undefined);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].engine, 'PostgreSQL');
  assert.equal(session.snapshot().selected.engine, 'postgresql');
  const dialog = dataSourcesBackdrop(workbench)?.children[0];
  const cancel = dialog.children[2].children.at(-1).children.find(child => child.textContent === 'Cancel');
  cancel.click(); await flush();
  assert.equal(Boolean(dataSourcesBackdrop(workbench)), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.allDataSourcesMenu');
  popup().children[1].click();
  const athena = backdrop().children[1].children[0].children.find(child => child.dataset.menuLabel === 'Amazon Athena');
  assert.equal(athena.disabled, false);
  assert.equal(athena.attributes.get('title'), 'Set up a local JDBC driver for this Basic provider');
  athena.click(); await flush();
  assert.equal(calls.at(-1).engine, 'Amazon Athena');
  assert.equal(session.snapshot().section, 'Drivers');
  assert.equal(session.snapshot().problem, null);
  dataSourcesBackdrop(workbench).children[0].children[2].children.at(-1).children
    .find(child => child.textContent === 'Cancel').click(); await flush();
});

test('Data Sources and Drivers opens a separate window and discards drafts on both close paths', async () => {
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  let session, cancelled = 0;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine });
      return { sessionId: 'separate-dialog-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) {
      if (request.action === 'cancel') cancelled++;
      return session.dispatch(request);
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'MySQL' });
  const first = workbench.auxiliaryWindows[0];
  assert.deepEqual([first.options.bounds.width, first.options.bounds.height], [996, 757]);
  assert.equal(first.options.frameless, true);
  assert.equal(first.options.nativeTitlebar, false);
  assert.ok(dataSourcesBackdrop(workbench)?.querySelector('.rb-datasources-dialog'));
  assert.ok(workbench.root.querySelector('.rb-datasources-main-blocker'));
  assert.equal(workbench.root.inert, true);
  dataSourcesBackdrop(workbench).children[0].children[0].children[1].click();
  await flush();
  assert.equal(cancelled, 1);
  assert.equal(dataSourcesBackdrop(workbench), undefined);
  assert.equal(workbench.root.querySelector('.rb-datasources-main-blocker'), undefined);
  assert.notEqual(workbench.root.inert, true);
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'MySQL' });
  workbench.auxiliaryWindows[1].closeByUser();
  await flush();
  assert.equal(cancelled, 2);
  assert.equal(dataSourcesBackdrop(workbench), undefined);
  assert.notEqual(workbench.root.inert, true);
});

test('DataGrip Test Connection asks to trust an untrusted project and resumes only after approval', async () => {
  const uri = { scheme: 'file', fsPath: 'C:\\owned\\project', path: 'C:\\owned\\project' };
  const profile = { id: '11111111-1111-4111-8111-111111111111', name: 'Local dev', group: '',
    color: 'none', provider: 'mysql', host: '127.0.0.1', port: 3306, user: 'dev',
    database: 'app', tls: { mode: 'disabled' }, ssh: null };
  let trusted = false, trustApplies = false, tests = 0, session, workbench;
  const trustScopes = [];
  const workspaceFolders = [{ uri }];
  const manager = {
    list: () => [{ id: profile.id, profile: structuredClone(profile), revision: 1, hasSavedPassword: false }],
    async test({ profile: requested }) { tests++; assert.equal(requested.id, profile.id);
      return { database: requested.database, serverVersion: '8.4' }; },
    async save() { assert.fail('Test Connection must not save a profile.'); },
    async remove() { assert.fail('Test Connection must not remove a profile.'); }
  };
  const trustService = {
    async getUriTrustInfo(requested) { assert.equal(requested, uri); return { uri: requested, trusted }; },
    async setUrisTrust(uris, value) {
      trustScopes.push([uris, value]);
      if (trustApplies) { trusted = value; workbench.updateContext('isWorkspaceTrusted', value); }
    }
  };
  workbench = createWorkbench('datagrip', false, 1, [], {
    workspaceFolders, trustService, externalCommands: {
      'rocketbrain.connections.dialogOpen'(options) {
        session = createDataSourceDialogSession(manager,
          { selectedId: options.selectedId, isTrusted: () => trusted });
        return { sessionId: 'untrusted-connection-session', ...session.snapshot() };
      },
      'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
    }
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const backdrop = () => dataSourcesBackdrop(workbench);
  const dialog = () => backdrop()?.children[0];
  const button = (root, label) => descendants(root).find(child => child.tag === 'button' && child.textContent === label);
  const review = () => backdrop()?.querySelector('.rb-datasources-trust-overlay');
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { selectedId: profile.id });
  assert.equal(session.snapshot().restricted, true);
  assert.equal(button(dialog(), 'Test Connection').disabled, false);

  button(dialog(), 'Test Connection').click(); await flush();
  assert.equal(review().children[0].attributes.get('aria-label'), 'Trust Project to Connect');
  assert.equal(tests, 0);
  button(review(), 'Stay in Safe Mode').click(); await flush();
  assert.equal(review(), undefined);
  assert.equal(trusted, false);
  assert.equal(tests, 0);

  button(dialog(), 'Test Connection').click(); await flush();
  workspaceFolders[0] = { uri: { scheme: 'file', fsPath: 'C:\\different', path: 'C:\\different' } };
  button(review(), 'Trust Project').click();
  for (let index = 0; index < 4; index++) await flush();
  assert.match(descendants(review()).map(child => child.textContent || '').join(' '),
    /open project changed/);
  assert.equal(trustScopes.length, 0);
  assert.equal(tests, 0);
  workspaceFolders[0] = { uri };
  button(review(), 'Trust Project').click();
  for (let index = 0; index < 6; index++) await flush();
  assert.ok(review());
  assert.match(descendants(review()).map(child => child.textContent || '').join(' '),
    /Project trust could not be confirmed/);
  assert.equal(tests, 0);
  trustApplies = true;
  button(review(), 'Trust Project').click();
  for (let index = 0; index < 8; index++) await flush();
  assert.equal(review(), undefined);
  assert.deepEqual(trustScopes.map(([uris, value]) => [Array.from(uris, item => item.fsPath), value]),
    [[[uri.fsPath], true], [[uri.fsPath], true]]);
  assert.equal(session.snapshot().restricted, false);
  assert.equal(session.snapshot().selected.test.ok, true);
  assert.equal(tests, 1);
  button(dialog(), 'Cancel').click(); await flush();
});

test('Data Sources and Drivers vetoes native close while a session action is pending', async () => {
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  let session, finishTest, cancelled = 0;
  const pendingTest = new Promise(resolve => { finishTest = resolve; });
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { engine: 'MySQL' });
      return { sessionId: 'pending-dialog-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) {
      if (request.action === 'test') return pendingTest.then(() => session.snapshot());
      if (request.action === 'cancel') cancelled++;
      return session.dispatch(request);
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'MySQL' });
  const window = workbench.auxiliaryWindows[0];
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const testButton = descendants(dataSourcesBackdrop(workbench)).find(child =>
    child.tag === 'button' && child.textContent === 'Test Connection');
  testButton.click();
  await flush();
  window.closeByUser();
  assert.ok(workbench.events.some(event => event[0] === 'aux-veto'));
  assert.ok(dataSourcesBackdrop(workbench));
  assert.equal(cancelled, 0);
  finishTest();
  await flush();
  window.closeByUser();
  await flush();
  assert.equal(cancelled, 1);
  assert.equal(dataSourcesBackdrop(workbench), undefined);
});

test('Data Sources and Drivers cancels after a forced unload finishes its pending action', async () => {
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  let session, finishTest, cancelled = 0;
  const pendingTest = new Promise(resolve => { finishTest = resolve; });
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { engine: 'MySQL' });
      return { sessionId: 'forced-unload-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) {
      if (request.action === 'test') return pendingTest.then(() => session.snapshot());
      if (request.action === 'cancel') cancelled++;
      return session.dispatch(request);
    }
  } });
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'MySQL' });
  const window = workbench.auxiliaryWindows[0];
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  descendants(dataSourcesBackdrop(workbench)).find(child =>
    child.tag === 'button' && child.textContent === 'Test Connection').click();
  await flush();
  window.dispose();
  assert.equal(cancelled, 0);
  finishTest();
  await flush();
  assert.equal(cancelled, 1);
  assert.equal(dataSourcesBackdrop(workbench), undefined);
  assert.notEqual(workbench.root.inert, true);
});

test('Data Sources and Drivers cancels its draft if a separate window cannot open', async () => {
  let cancelled = 0;
  const workbench = createWorkbench('datagrip', false, 0, [], {
    failAuxiliaryOpen: () => true,
    externalCommands: {
      'rocketbrain.connections.dialogOpen': () => ({ sessionId: 'window-open-failed' }),
      'rocketbrain.connections.dialogAction': request => {
        if (request.action === 'cancel') cancelled++;
        return { closed: true };
      },
    }
  });
  await assert.rejects(workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog'),
    /Auxiliary window unavailable/);
  await flush();
  assert.equal(cancelled, 1);
  assert.equal(workbench.auxiliaryWindows.length, 0);
  assert.equal(workbench.root.querySelector('.rb-datasources-main-blocker'), undefined);
  assert.equal(dataSourcesBackdrop(workbench), undefined);
});

test('Data Sources and Drivers keeps provider, settings, problems, and commit controls in one dialog', async () => {
  const stored = new Map(), operations = [];
  const manager = {
    list: () => [...stored.values()].map(row => structuredClone(row)),
    async test(request) {
      operations.push(['test', request.profile.name]);
      if (request.password === 'wrong') throw Object.assign(Error('Authentication failed.'), { code: 'ROCKETBRAIN_PROFILE' });
      return { database: request.profile.database, serverVersion: '8.4' };
    },
    async save(request) {
      operations.push(['save', request.profile.name, request.rememberPassword]);
      const row = { id: request.profile.id, profile: structuredClone(request.profile),
        revision: (stored.get(request.profile.id)?.revision || 0) + 1,
        hasSavedPassword: request.rememberPassword, passwordPolicy: request.passwordPolicy };
      stored.set(row.id, row); return row;
    },
    async remove(request) { operations.push(['remove', request.id]); stored.delete(request.id); }
  };
  let session;
  const externalCommands = {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine, selectedId: options?.selectedId });
      return { sessionId: 'desktop-test-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) {
      assert.equal(request.sessionId, 'desktop-test-session');
      return session.dispatch(request);
    }
  };
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  workbench.databaseHomeEditor.querySelector('.rb-database-home-actions').children[1].click();
  await flush();
  assert.equal(dialog().attributes.get('aria-label'), 'Data Sources and Drivers');
  assert.ok(button('Data Sources'));
  assert.ok(button('Drivers'));
  assert.ok(button('Test Connection'));
  assert.ok(button('Apply'));
  assert.ok(button('OK'));
  assert.ok(button('Cancel'));
  assert.equal(descendants(dialog()).filter(child => child.className === 'rb-datasources-list-item').length, 51);
  assert.equal(button('Apply').disabled, true);
  assert.equal(button('Oracle').disabled, true);
  button('Drivers').click(); await flush();
  button('Oracle').click(); await flush();
  assert.equal(descendants(dialog()).some(child => String(child.textContent || '').includes('no central dialog connection adapter')), true);
  button('Data Sources').click(); await flush();
  const add = descendants(dialog()).find(child => child.attributes.get('aria-label') === 'Add data source');
  add.click(); await flush();
  button('MySQL').click(); await flush();
  assert.equal(button('General').classList.contains('rb-datasources-selected'), true);
  assert.ok(button('SSH/SSL'));
  assert.equal(input('Driver').value, 'mysql');
  assert.equal(input('Driver').disabled, true);
  assert.equal(input('Name').value, '@localhost');
  assert.equal(input('Host').value, 'localhost');
  assert.equal(input('Port').value, '3306');
  assert.equal(input('Save').value, 'forever');
  assert.equal(input('URL').value, 'jdbc:mysql://localhost:3306');
  assert.equal(button('Add comment').disabled, false);
  button('Add comment').click(); await flush(); await flush();
  assert.equal(input('Add comment'), undefined);
  const mysqlComment = input('Comment'); assert.ok(mysqlComment);
  mysqlComment.value = 'Reporting source'; mysqlComment.listeners.get('input')();
  assert.ok(button('Unix Socket'));
  assert.ok(button('URL only'));
  const authentication = input('Authentication'); authentication.value = 'no-auth';
  authentication.listeners.get('change')(); await flush(); await flush();
  assert.equal(input('Password'), undefined);
  assert.equal(session.snapshot().selected.passwordPolicy, 'never');
  const userPassword = input('Authentication'); userPassword.value = 'user-password';
  userPassword.listeners.get('change')(); await flush(); await flush();
  assert.ok(input('Password'));
  button('Unix Socket').click(); await flush();
  assert.ok(input('Socket'));
  assert.equal(input('Host'), undefined);
  button('URL only').click(); await flush();
  assert.equal(input('URL').value, 'jdbc:mysql://localhost:3306');
  assert.equal(input('Database'), undefined);
  button('default').click(); await flush();
  for (const [label, value] of [['Name', 'Local source'], ['User', 'dev'], ['Database', 'app'], ['Password', 'wrong']]) {
    const field = input(label); field.value = value; field.listeners.get('input')();
  }
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(operations.filter(item => item[0] === 'test').length, 1);
  assert.equal(stored.size, 0);
  assert.equal(descendants(dialog()).some(child => child.textContent === 'Authentication failed.'), true);
  assert.equal(descendants(dialog()).some(child => String(child.textContent || '').includes('wrong')), false);
  const password = input('Password'); password.value = 'correct'; password.listeners.get('input')();
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(operations.filter(item => item[0] === 'test').length, 2);
  assert.equal(stored.size, 0);
  const save = input('Save'); save.value = 'never'; save.listeners.get('change')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 1);
  assert.equal([...stored.values()][0].profile.comment, 'Reporting source');
  assert.equal(operations.find(item => item[0] === 'save')[2], false);
  assert.equal(input('Password').value, '');
  button('SSH/SSL').click(); await flush();
  const tls = input('TLS'); tls.value = 'verify'; tls.listeners.get('change')();
  await flush(); await flush();
  assert.ok(input('Certificate DNS name'));
  button('General').click(); await flush();
  const unsavedName = input('Name'); unsavedName.value = 'Unapplied rename'; unsavedName.listeners.get('input')();
  const unsavedComment = input('Comment'); unsavedComment.value = 'Unapplied comment'; unsavedComment.listeners.get('input')();
  assert.equal(button('Apply').disabled, false);
  button('Cancel').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.equal(stored.size, 1);
  assert.equal([...stored.values()][0].profile.name, 'Local source');
  assert.equal([...stored.values()][0].profile.comment, 'Reporting source');
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog'); await flush();
  button('MariaDB').click(); await flush();
  assert.equal(input('Driver').value, 'mariadb');
  assert.equal(input('URL').value, 'jdbc:mariadb://localhost:3306');
  assert.equal(button('Add comment').disabled, false);
  button('Add comment').click(); await flush(); await flush();
  const mariadbComment = input('Comment'); assert.ok(mariadbComment);
  mariadbComment.value = 'Staging source'; mariadbComment.listeners.get('input')();
  assert.equal(descendants(dialog()).some(child => String(child.textContent || '').includes('bundled MySQL-compatible driver')), true);
  assert.deepEqual(input('Save').children.map(child => child.attributes.get('value')),
    ['never', 'forSession', 'untilRestart', 'forever']);
  assert.equal(input('Save').children.every(child => child.disabled === false), true);
  for (const [label, value] of [['Name', 'Unapplied source'], ['User', 'dev'],
    ['Database', 'sample'], ['Password', 'ephemeral-078']]) {
    const field = input(label); field.value = value; field.listeners.get('input')();
  }
  const policy = input('Save'); policy.value = 'forSession'; policy.listeners.get('change')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 2);
  assert.equal([...stored.values()].find(row => row.profile.name === 'Unapplied source')?.profile.comment, 'Staging source');
  assert.equal([...stored.values()].find(row => row.profile.name === 'Unapplied source')?.passwordPolicy, 'forSession');
  assert.equal(operations.at(-1)[2], false);
  assert.equal(JSON.stringify([...stored.values()]).includes('ephemeral-078'), false);
  button('Close').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.equal(stored.size, 2);
});

test('central Data Sources Options renders session control and reviews connected Apply Changes', async () => {
  const profile = { id: '11111111-1111-4111-8111-111111111111', name: 'Shared MySQL',
    provider: 'mysql', group: '', color: 'none', host: '127.0.0.1', port: 3306, user: 'dev',
    database: 'app', tls: { mode: 'disabled' }, ssh: null, sessionControl: 'single-shared' };
  let saved = { id: profile.id, profile, revision: 1, hasSavedPassword: false, passwordPolicy: 'never' };
  const decisions = [];
  const manager = { list: () => [structuredClone(saved)],
    async test() { return { database: 'app', serverVersion: '8.4' }; },
    async save(request) {
      decisions.push(request.sessionModeApply);
      saved = { ...saved, profile: structuredClone(request.profile), revision: saved.revision + 1 };
      return structuredClone(saved);
    }, async remove() { throw Error('No removal expected.'); } };
  const database = { activeConnectionProfile: () => ({ id: profile.id }), hasProfileConsole: () => false };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { selectedId: options?.selectedId,
        engine: options?.engine, database });
      return { sessionId: 'session-control-central', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const backdrop = () => dataSourcesBackdrop(workbench);
  const dialog = () => backdrop()?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  const review = () => backdrop()?.children.find(child => child.className.includes('rb-datasources-session-overlay'));
  const reviewButton = label => descendants(review()).find(child => child.tag === 'button' && child.textContent === label);

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { selectedId: profile.id });
  button('Options').click(); await flush();
  assert.equal(input('Session control').value, 'single-shared');
  assert.ok(descendants(dialog()).some(child => child.textContent === 'Connection settings'));
  input('Session control').value = 'shared-introspection'; input('Session control').listeners.get('change')();
  button('Apply').click(); await flush(); await flush();
  assert.ok(review()); assert.equal(review().children[0].attributes.get('aria-label'), 'Apply Changes');
  reviewButton('Cancel').click(); await flush();
  assert.deepEqual(decisions, []); assert.equal(saved.profile.sessionControl, 'single-shared');
  button('Apply').click(); await flush(); await flush();
  reviewButton('No').click(); await flush(); await flush();
  assert.deepEqual(decisions, ['keep']);
  assert.equal(saved.profile.sessionControl, 'shared-introspection');
  assert.equal(review(), undefined);
  const mode = input('Session control'); mode.value = 'dedicated'; mode.listeners.get('change')();
  button('Apply').click(); await flush(); await flush();
  reviewButton('Yes').click(); await flush(); await flush();
  assert.deepEqual(decisions, ['keep', 'disconnect']);
  assert.equal(saved.profile.sessionControl, 'dedicated');
  button('Close').click(); await flush();

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'MySQL' });
  button('Options').click(); await flush();
  assert.equal(input('Session control').value, 'single-shared');
  button('Cancel').click(); await flush();

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'MariaDB' });
  button('Options').click(); await flush();
  assert.equal(input('Session control').value, 'single-shared');
  button('Cancel').click(); await flush();

  delete saved.profile.sessionControl;
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { selectedId: profile.id });
  button('Options').click(); await flush();
  assert.equal(input('Session control').value, 'legacy');
  button('Cancel').click(); await flush();
});

test('Data Sources and Drivers Schemas checkboxes share the connected catalog and honor Cancel and Apply', async () => {
  const profile = { id: '11111111-1111-4111-8111-111111111111', name: 'Local MySQL',
    provider: 'mysql', group: '', color: 'none', host: '127.0.0.1', port: 3306, user: 'dev',
    database: 'app', tls: { mode: 'disabled' }, ssh: null };
  const saved = { id: profile.id, profile, revision: 1, hasSavedPassword: false };
  const manager = { list: () => [structuredClone(saved)],
    async test() { return { database: 'app', serverVersion: '8.4' }; },
    async save() { throw Error('Schema selection must not save the profile.'); },
    async remove() { throw Error('Schema selection must not remove the profile.'); } };
  const live = { connection: 'mysql-1', epoch: 3, database: 'app', generation: 1 };
  const selected = ['app'], commits = [];
  const schemaCatalog = { currentOffer: () => ({ ...live }),
    async visibleSchemas() { return { names: ['app', 'audit'], kinds: [], truncated: false }; },
    selection: () => ({ schemas: [...selected], excluded: [] }),
    async select(names, offer) {
      assert.deepEqual(offer, live);
      selected.splice(0, selected.length, ...names); commits.push([...names]); live.generation++;
    } };
  const database = { activeConnectionProfile: () => profile };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { selectedId: profile.id, schemaCatalog, database });
      return { sessionId: 'schemas-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { selectedId: profile.id });
  button('Schemas').click(); await flush(); await flush();
  assert.equal(input('Database'), undefined);
  assert.equal(input('Introspect schema app').checked, true);
  assert.equal(input('Introspect schema audit').checked, false);
  assert.equal(button('Apply').disabled, true);
  input('Introspect schema audit').checked = true;
  input('Introspect schema audit').listeners.get('change')(); await flush(); await flush();
  assert.equal(button('Apply').disabled, false);
  assert.deepEqual(selected, ['app']);
  button('Test Connection').click(); await flush(); await flush();
  assert.deepEqual(selected, ['app']);
  button('Cancel').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.deepEqual(commits, []);

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { selectedId: profile.id });
  button('Schemas').click(); await flush(); await flush();
  input('Introspect schema audit').checked = true;
  input('Introspect schema audit').listeners.get('change')(); await flush(); await flush();
  button('Apply').click(); await flush(); await flush();
  assert.deepEqual(selected, ['app', 'audit']);
  assert.deepEqual(commits, [['app', 'audit']]);
  assert.equal(button('Apply').disabled, true);
  button('Close').click(); await flush();
  assert.equal(dialog(), undefined);
});

test('Data source template button opens its name dialog and reuses settings from the left template section', async () => {
  const source = { id: '11111111-1111-4111-8111-111111111111', name: 'Shared MySQL',
    provider: 'mysql', group: '', color: 'none', host: 'mysql.example.test', port: 3306,
    user: 'operator', database: 'app', tls: { mode: 'disabled' }, ssh: null };
  const stored = new Map([[source.id, { id: source.id, profile: source, revision: 1,
    hasSavedPassword: true, passwordPolicy: 'forever' }]]);
  const persisted = new Map();
  const templateAdapter = createDataSourceTemplates({ state: {
    get: (key, fallback) => structuredClone(persisted.get(key) ?? fallback),
    async update(key, value) { persisted.set(key, structuredClone(value)); }
  } });
  const manager = { list: () => structuredClone([...stored.values()]),
    async test() { throw Error('No connection should open.'); },
    async save(request) {
      const row = { id: request.profile.id, profile: structuredClone(request.profile), revision: 1,
        hasSavedPassword: request.rememberPassword, passwordPolicy: request.passwordPolicy };
      stored.set(row.id, row); return row;
    }, async remove({ id }) { stored.delete(id); } };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { selectedId: options?.selectedId, templateAdapter });
      return { sessionId: 'template-dialog-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const backdrop = () => dataSourcesBackdrop(workbench);
  const dialog = () => backdrop()?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  const nameDialog = () => backdrop()?.children.find(child => child.className.includes('rb-datasources-template-overlay'));
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { selectedId: source.id });
  await flush();
  assert.equal(button('Save as Template').disabled, false);
  assert.equal(button('Save as Template').parentElement.className, 'rb-datasources-tabs-row');
  button('Save as Template').click(); await flush(); await flush();
  assert.equal(nameDialog().children[0].attributes.get('aria-label'), 'Save Data Source as Template');
  const modalButton = label => descendants(nameDialog()).find(child => child.tag === 'button' && child.textContent === label);
  modalButton('Cancel').click(); await flush();
  assert.equal(nameDialog(), undefined);
  assert.equal(templateAdapter.list().length, 0);
  button('Save as Template').click(); await flush(); await flush();
  const name = descendants(nameDialog()).find(child => child.attributes.get('aria-label') === 'Template name');
  name.value = 'Reusable MySQL';
  modalButton('OK').click(); await flush(); await flush();
  assert.equal(nameDialog(), undefined);
  assert.equal(session.snapshot().section, 'Data Source Templates');
  assert.equal(button('Data Source Templates').classList.contains('rb-datasources-selected'), true);
  assert.equal(button('Create Data Source').disabled, false);
  assert.equal(templateAdapter.list().length, 0, 'outer Apply owns persistence');
  button('Create Data Source').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.host, source.host);
  assert.equal(session.snapshot().selected.profile.user, '');
  assert.equal(session.snapshot().selected.passwordPolicy, 'never');
  assert.equal(input('User').value, '');
  const user = input('User'); user.value = 'new-user'; user.listeners.get('input')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(templateAdapter.list().length, 1);
  assert.equal(stored.size, 2);
  assert.equal(JSON.stringify([...persisted.values()]).includes('operator'), false);
});

test('invalid data source comment keeps the visible draft and other fields until corrected', async () => {
  const stored = new Map(), saves = [];
  const manager = {
    list: () => [...stored.values()].map(row => structuredClone(row)),
    async test() { return { database: 'app', serverVersion: '8.4' }; },
    async save(request) {
      saves.push(request.profile.name);
      const row = { id: request.profile.id, profile: structuredClone(request.profile),
        revision: 1, hasSavedPassword: false, passwordPolicy: request.passwordPolicy };
      stored.set(row.id, row); return row;
    },
    async remove(request) { stored.delete(request.id); }
  };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine });
      return { sessionId: 'invalid-comment-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog'); await flush();
  button('MySQL').click(); await flush();
  button('Add comment').click(); await flush(); await flush();
  for (const [label, value] of [['Name', 'Reviewed source'], ['User', 'dev'], ['Database', 'app'],
    ['Comment', 'password=private']]) {
    const field = input(label); field.value = value; field.listeners.get('input')();
  }
  const policy = input('Save'); policy.value = 'never'; policy.listeners.get('change')();
  for (let attempt = 0; attempt < 2; attempt++) {
    button('Apply').click(); await flush(); await flush();
    assert.equal(stored.size, 0, 'an invalid visible draft must never be silently skipped');
    assert.equal(input('Name').value, 'Reviewed source');
    assert.equal(input('User').value, 'dev');
    assert.equal(input('Database').value, 'app');
    assert.equal(input('Comment').value, 'password=private');
    assert.equal(input('Save').value, 'never');
    assert.equal(button('Apply').disabled, false);
  }
  const comment = input('Comment'); comment.value = 'Reviewed connection'; comment.listeners.get('input')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 1);
  assert.deepEqual(saves, ['Reviewed source']);
  assert.equal([...stored.values()][0].profile.comment, 'Reviewed connection');
  assert.equal([...stored.values()][0].profile.user, 'dev');
  assert.equal([...stored.values()][0].profile.database, 'app');
  assert.equal([...stored.values()][0].passwordPolicy, 'never');
});

test('Drivers tab edits and tests a custom JDBC driver before Apply and opens the saved connection', async () => {
  const saved = new Map(), calls = [];
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const driverAdapter = {
    list: () => [...saved.values()].map(row => structuredClone(row)),
    normalize: profile => structuredClone(profile),
    async test(request) {
      calls.push(['test', request.profile.driverClass, request.url, request.user, request.password]);
      return { database: 'TEST', serverVersion: '2.2', product: 'H2', objects: 1 };
    },
    async save({ profile }) {
      calls.push(['save', profile.name]);
      const row = { id: profile.id, profile: structuredClone(profile), revision: 'r1' };
      saved.set(row.id, row); return row;
    },
    async remove({ id }) { saved.delete(id); return { removed: true }; }
  };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { driverAdapter });
      return { sessionId: 'custom-driver-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.jdbc.dialogPickCustomDriverJars'() {
      calls.push(['pick']); return ['C:\\drivers\\h2.jar', 'C:\\drivers\\helper.jar'];
    },
    'rocketbrain.jdbc.openProfile'(request) { calls.push(['open', request.profileId]); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const labeled = label => descendants(dialog()).filter(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog');
  button('Drivers').click(); await flush();
  assert.equal(labeled('Add driver').length, 1);
  button('Amazon Athena').click(); await flush();
  assert.equal(button('Create Data Source').disabled, true,
    'a Basic row must not offer a source path when the custom source adapter is absent');
  assert.equal(descendants(dialog()).some(child =>
    String(child.textContent || '').includes('User driver setup is unavailable')), true);
  dialog().listeners.get('keydown')({ key: 'Insert', altKey: true, ctrlKey: false, shiftKey: false,
    preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.equal(labeled('Class').length, 1);
  for (const [label, value] of [['Name', 'H2 local'], ['Class', 'org.h2.Driver'],
    ['URL template', 'jdbc:h2:file:{database}'], ['User', 'sa']]) {
    const field = labeled(label)[0]; field.value = value; field.listeners.get('input')();
  }
  button('Choose JARs…').click(); await flush(); await flush();
  assert.equal(session.snapshot().selectedDriver.profile.jar, 'C:\\drivers\\h2.jar');
  assert.deepEqual(session.snapshot().selectedDriver.profile.libraries, ['C:\\drivers\\helper.jar']);
  const testUrl = labeled('JDBC URL')[0]; testUrl.value = 'jdbc:h2:file:C:/owned/test';
  testUrl.listeners.get('input')();
  const testUser = labeled('User').at(-1); testUser.value = 'sa'; testUser.listeners.get('input')();
  const password = labeled('Password')[0]; password.value = 'secret-for-test'; password.listeners.get('input')();
  button('Test Connection').click(); await flush(); await flush();
  assert.deepEqual(calls.find(call => call[0] === 'test'),
    ['test', 'org.h2.Driver', 'jdbc:h2:file:C:/owned/test', 'sa', 'secret-for-test']);
  assert.equal(saved.size, 0);
  assert.equal(descendants(dialog()).some(child => String(child.textContent || '').includes('secret-for-test')), false);
  button('Apply').click(); await flush(); await flush();
  assert.equal(saved.size, 1);
  assert.ok(button('Open Connection'));
  const id = [...saved.keys()][0];
  button('Open Connection').click(); await flush(); await flush();
  assert.equal(dialog(), undefined);
  assert.deepEqual(calls.find(call => call[0] === 'open'), ['open', id]);
});

test('Basic Support driver row leads to a generic JDBC draft without claiming named provider support', async () => {
  const drivers = new Map(), sources = new Map();
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const driverAdapter = {
    list: () => [...drivers.values()].map(row => structuredClone(row)),
    async test() { return { ok: true }; },
    normalize(profile) {
      if (!profile.name || !profile.jar || !profile.driverClass || !profile.urlTemplate.startsWith('jdbc:'))
        throw Object.assign(Error('Incomplete driver.'), { code: 'ROCKETBRAIN_JDBC_DRIVER_DIALOG' });
      return structuredClone(profile);
    },
    async save({ profile }) {
      const row = { id: profile.id, profile: structuredClone(profile), revision: 'd1' };
      drivers.set(row.id, row); return structuredClone(row);
    },
    async remove({ id }) { drivers.delete(id); }
  };
  const customJdbcAdapter = {
    list: () => [...sources.values()].map(row => structuredClone(row)),
    async open() { return { close() {} }; },
    normalize(profile) {
      if (!profile.jdbcUrl.startsWith('jdbc:') || profile.jdbcUrl.includes('{'))
        throw Object.assign(Error('Complete the JDBC URL.'), { code: 'ROCKETBRAIN_JDBC_SOURCE' });
      return structuredClone(profile);
    },
    async test({ profile, password }) {
      assert.equal(profile.jdbcUrl, 'jdbc:fixture:reports');
      assert.equal(password, 'attempt-secret');
      return { database: 'reports', serverVersion: '1' };
    },
    async save({ profile }) {
      const row = { id: profile.id, profile: structuredClone(profile), revision: 's1',
        engine: 'custom-jdbc', driverStatus: 'ready', hasSavedPassword: false };
      sources.set(row.id, row); return structuredClone(row);
    },
    async remove({ id }) { sources.delete(id); }
  };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { driverAdapter, customJdbcAdapter });
      return { sessionId: 'basic-jdbc-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.jdbc.dialogPickCustomDriverJars'() { return ['C:\\drivers\\fixture.jar']; }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  const openBasic = async () => {
    await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog'); await flush();
    const provider = button('Amazon Athena');
    assert.ok(provider, 'the central Add list contains the Basic provider');
    assert.equal(provider.disabled, false, 'the Basic provider opens its user-driver setup');
    assert.equal(button('Amazon DocumentDB').disabled, true,
      'a Complete provider without a dedicated route stays unavailable');
    provider.click(); await flush();
    assert.equal(session.snapshot().driverId, 'DG-VENDOR-30');
    assert.equal(session.snapshot().customJdbcRouteAvailable, true);
    assert.equal(button('Create Data Source').disabled, false);
    const settings = descendants(dialog()).find(child => child.className === 'rb-datasources-content');
    assert.equal(descendants(settings).includes(button('Create Data Source')), true);
    assert.equal(descendants(dialog()).some(child => String(child.textContent || '').includes('local JAR and Class')), true);
  };

  await openBasic();
  button('Create Data Source').click(); await flush();
  assert.equal(session.snapshot().selectedDriver.created, true);
  assert.equal(session.snapshot().selectedDriver.profile.name, 'Amazon Athena');
  assert.equal(session.snapshot().dataSources.length, 0);
  const cancelledName = input('Name'); cancelledName.value = 'Discard this driver';
  cancelledName.listeners.get('input')();
  button('Cancel').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.equal(drivers.size, 0);

  await openBasic();
  button('Create Data Source').click(); await flush();
  const name = input('Name'); name.value = 'Approved fixture'; name.listeners.get('input')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(session.snapshot().lastApply.failed, true);
  assert.match(session.snapshot().problem.message, /Review the custom driver fields/);
  assert.equal(input('Name').value, 'Approved fixture');
  assert.equal(drivers.size, 0);
  const driverClass = input('Class'); driverClass.value = 'fixture.sql.Driver'; driverClass.listeners.get('input')();
  const template = input('URL template'); template.value = 'jdbc:fixture:{database}';
  template.listeners.get('input')();
  button('Choose JARs…').click(); await flush(); await flush();
  button('Apply').click(); await flush(); await flush();
  assert.equal(drivers.size, 1);
  assert.equal(session.snapshot().selectedDriver.created, false);
  assert.ok(button('Create Data Source'));
  button('Create Data Source').click(); await flush();
  assert.equal(session.snapshot().selected.engine, 'custom-jdbc');
  assert.equal(session.snapshot().selected.profile.name, 'New Approved fixture Data Source');
  const url = input('URL'); url.value = 'jdbc:fixture:reports'; url.listeners.get('input')();
  const password = input('Password'); password.value = 'attempt-secret'; password.listeners.get('input')();
  button('Test Connection').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.test.ok, true);
  assert.equal(JSON.stringify(session.snapshot()).includes('attempt-secret'), false);
  button('Apply').click(); await flush(); await flush();
  assert.equal(sources.size, 1);
  assert.equal(JSON.stringify([...sources.values()]).includes('attempt-secret'), false);
  button('Close').click(); await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog'); await flush();
  assert.equal(session.snapshot().dataSources.length, 1);
  assert.equal(session.snapshot().customDrivers.length, 1);
  assert.equal(session.snapshot().dataSources[0].engine, 'custom-jdbc');
  assert.equal(session.snapshot().drivers.find(item => item.name === 'Amazon Athena').dialogAdapter, null);
  button('Cancel').click(); await flush();
});

test('a saved custom driver creates a central read-only data source with Test and Apply', async () => {
  const driverId = '33333333-3333-4333-8333-333333333333';
  const driver = { id: driverId, revision: 'd1', profile: { id: driverId, name: 'Fixture JDBC',
    driverClass: 'fixture.sql.Driver', jar: 'C:\\fixture.jar', libraries: [],
    urlTemplate: 'jdbc:fixture:{database}', user: 'reader' } };
  const stored = new Map(), calls = [];
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const driverAdapter = { list: () => [structuredClone(driver)], normalize: profile => profile };
  const customJdbcAdapter = {
    list: () => [...stored.values()].map(row => structuredClone(row)),
    normalize: profile => structuredClone(profile),
    async test({ profile, password }) {
      calls.push(['test', profile.jdbcUrl, password]);
      return { database: 'fixture', serverVersion: '1' };
    },
    async save({ profile }) {
      calls.push(['save', profile.name]);
      const row = { id: profile.id, profile: structuredClone(profile), revision: 's1',
        engine: 'custom-jdbc', driverStatus: 'ready', hasSavedPassword: false };
      stored.set(row.id, row); return structuredClone(row);
    },
    async remove({ id }) { stored.delete(id); return { removed: true }; }
  };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { driverAdapter, customJdbcAdapter });
      return { sessionId: 'custom-source-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.jdbc.openSource'(request) { calls.push(['open', request.sourceId]); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog');
  button('Drivers').click(); await flush();
  input('Fixture JDBC custom driver').click(); await flush();
  button('Create Data Source').click(); await flush();
  assert.equal(session.snapshot().selected.engine, 'custom-jdbc');
  assert.equal(input('Driver').value, driverId);
  assert.equal(input('Save').value, 'never');
  const url = input('URL'); url.value = 'jdbc:fixture:reports'; url.listeners.get('input')();
  const password = input('Password'); password.value = 'one-time-secret'; password.listeners.get('input')();
  button('Test Connection').click(); await flush(); await flush();
  assert.deepEqual(calls.find(call => call[0] === 'test'), ['test', 'jdbc:fixture:reports', 'one-time-secret']);
  assert.equal(stored.size, 0);
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 1);
  assert.equal(JSON.stringify([...stored.values()]).includes('one-time-secret'), false);
  const id = [...stored.keys()][0];
  const sourceItem = descendants(dialog()).find(child => child.attributes.get('aria-label') ===
    'New Fixture JDBC Data Source data source');
  dialog().listeners.get('keydown')({ key: 'b', ctrlKey: true, altKey: false, shiftKey: false,
    target: sourceItem, preventDefault() {}, stopPropagation() {} });
  await flush();
  assert.equal(session.snapshot().selectedDriverId, driverId);
  button('Data Sources').click(); await flush();
  assert.ok(button('Open Connection'));
  button('Open Connection').click(); await flush(); await flush();
  assert.equal(dialog(), undefined);
  assert.deepEqual(calls.find(call => call[0] === 'open'), ['open', id]);
});

test('Drivers version selector stages approved files and Roll Back Changes discards the draft', async () => {
  const driverId = '33333333-3333-4333-8333-333333333333';
  const version1 = '44444444-4444-4444-8444-444444444444';
  const version2 = '55555555-5555-4555-8555-555555555555';
  const versions = [
    { id: version1, name: 'Initial driver', driverClass: 'fixture.Driver',
      jar: 'C:\\drivers\\v1.jar', libraries: [] },
    { id: version2, name: 'Driver 2', driverClass: 'fixture.DriverV2',
      jar: 'C:\\drivers\\v2.jar', libraries: ['C:\\drivers\\helper.jar'] }
  ];
  let saved = { id: driverId, revision: 'r1', selectedVersion: version1, versions,
    profile: { id: driverId, name: 'Fixture JDBC', driverClass: versions[0].driverClass,
      jar: versions[0].jar, libraries: [], urlTemplate: 'jdbc:fixture:{database}', user: '' } };
  const saves = [];
  const driverAdapter = {
    list: () => [structuredClone(saved)], normalize: profile => structuredClone(profile),
    async save({ profile, selectedVersion }) {
      saves.push(selectedVersion);
      saved = { ...saved, profile: structuredClone(profile), selectedVersion, revision: 'r2' };
      return structuredClone(saved);
    }
  };
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { driverAdapter });
      return { sessionId: 'version-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog');
  button('Drivers').click(); await flush();
  input('Fixture JDBC custom driver').click(); await flush();
  assert.equal(input('Driver Files Version').value, version1);
  input('Driver Files Version').value = version2;
  input('Driver Files Version').listeners.get('change')(); await flush(); await flush();
  assert.equal(session.snapshot().selectedDriver.selectedVersion, version2);
  assert.equal(input('Class').value, 'fixture.DriverV2');
  assert.equal(input('Driver JAR').value, 'C:\\drivers\\v2.jar');
  assert.equal(input('Additional JARs').value, 'C:\\drivers\\helper.jar');
  assert.equal(saved.selectedVersion, version1, 'selection alone must not save the driver');
  button('Roll Back Changes').click(); await flush(); await flush();
  assert.equal(input('Driver Files Version').value, version1);
  assert.equal(input('Class').value, 'fixture.Driver');
  assert.equal(session.snapshot().actions.apply, false);
  input('Driver Files Version').value = version2;
  input('Driver Files Version').listeners.get('change')(); await flush(); await flush();
  button('Apply').click(); await flush(); await flush();
  assert.deepEqual(saves, [version2]);
  assert.equal(saved.selectedVersion, version2);
  assert.equal(saved.profile.jar, 'C:\\drivers\\v2.jar');
  assert.equal(input('Driver Files Version').value, version2);
});

test('Explorer duplicate opens a numbered central draft and saves it only after Apply', async () => {
  const sourceId = '11111111-1111-4111-8111-111111111111';
  const source = { id: sourceId, profile: { id: sourceId, name: 'Local dev', group: '', color: 'none',
    host: '127.0.0.1', port: 3306, user: 'dev', database: 'app', tls: { mode: 'disabled' }, ssh: null },
  revision: 1, hasSavedPassword: true };
  const stored = new Map([[sourceId, source]]);
  const manager = {
    list: () => [...stored.values()].map(row => structuredClone(row)),
    async test() { throw Error('Duplicating must not connect.'); },
    async save(request) {
      const row = { id: request.profile.id, profile: structuredClone(request.profile), revision: 1,
        hasSavedPassword: request.rememberPassword === true };
      stored.set(row.id, row); return row;
    },
    async duplicate(request) {
      const original = stored.get(request.id);
      assert.equal(original.revision, request.revision);
      const row = { id: request.profile.id, profile: structuredClone(request.profile), revision: 1,
        hasSavedPassword: original.hasSavedPassword, passwordPolicy: 'forever' };
      stored.set(row.id, row); return row;
    },
    async remove() { throw Error('Duplicating must not remove.'); }
  };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, options);
      return { sessionId: 'duplicate-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const name = () => descendants(dialog()).find(child => child.attributes.get('aria-label') === 'Name');

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog',
    { selectedId: sourceId, startDuplicate: true });
  assert.equal(dialog().attributes.get('aria-label'), 'Data Sources and Drivers');
  assert.equal(name().value, 'Local dev [2]');
  assert.equal(button('Apply').disabled, false);
  assert.equal(stored.size, 1);
  button('Cancel').click(); await flush();
  assert.equal(dialog(), undefined);
  assert.equal(stored.size, 1);

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog',
    { selectedId: sourceId, startDuplicate: true });
  name().value = 'Local dev staging'; name().listeners.get('input')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 2);
  assert.equal([...stored.values()].find(row => row.id !== sourceId).profile.name, 'Local dev staging');
  assert.equal([...stored.values()].find(row => row.id !== sourceId).hasSavedPassword, true);
  assert.equal(button('Apply').disabled, true);
  assert.ok(button('Close'));
  button('Close').click();
  await flush();
  assert.equal(dialog(), undefined);
  assert.equal(stored.size, 2);

  const copy = [...stored.values()].find(row => row.id !== sourceId);
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { selectedId: copy.id });
  name().value = 'Local dev edited'; name().listeners.get('input')();
  button('Apply').click(); await flush(); await flush();
  assert.ok(button('Close'));
  name().value = 'Discarded edit'; name().listeners.get('input')();
  assert.ok(button('Cancel'));
  assert.equal(button('Close'), undefined);
  button('Cancel').click(); await flush();
  assert.equal(stored.get(copy.id).profile.name, 'Local dev edited');
});

test('legacy unclassified database profile asks for a driver before showing a JDBC URL', async () => {
  const legacy = { id: '11111111-1111-4111-8111-111111111111',
    profile: { id: '11111111-1111-4111-8111-111111111111', name: 'Legacy source',
      group: '', color: 'none', host: 'localhost', port: 3306, user: 'dev', database: 'app',
      tls: { mode: 'disabled' }, ssh: null }, revision: 1, hasSavedPassword: false,
    observed: { serverVersion: '8.4.13' } };
  const manager = { list: () => [structuredClone(legacy)], async test() {}, async save() {}, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager, { selectedId: legacy.id });
      return { sessionId: 'legacy-provider-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog'); await flush();
  assert.equal(input('Driver').value, 'mysql-family');
  assert.equal(input('Driver').disabled, false);
  assert.equal(input('URL').value, '');
  assert.equal(input('URL').disabled, true);
  assert.equal(button('URL only').disabled, true);
  const driver = input('Driver'); driver.value = 'mariadb'; driver.listeners.get('change')();
  await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.provider, 'mariadb');
  assert.equal(input('Driver').value, 'mariadb');
  assert.equal(input('URL').value, 'jdbc:mariadb://localhost:3306/app');
  button('Cancel').click(); await flush();
  assert.equal(legacy.profile.provider, undefined);
});

test('Data Sources dialog shows a partial Apply instead of implying atomic success', async () => {
  const stored = new Map(); let session;
  const manager = {
    list: () => [...stored.values()].map(row => structuredClone(row)),
    async test() { return { database: 'app', serverVersion: '8.4' }; },
    async save(request) {
      if (request.profile.name === 'Second') throw Object.assign(Error('Second source failed to save.'),
        { code: 'ROCKETBRAIN_PROFILE' });
      const row = { id: request.profile.id, profile: structuredClone(request.profile), revision: 1,
        hasSavedPassword: false };
      stored.set(row.id, row); return row;
    },
    async remove() {}
  };
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'() {
      session = createDataSourceDialogSession(manager);
      return { sessionId: 'partial-session', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);
  const enter = name => {
    for (const [label, value] of [['Name', name], ['User', 'dev'], ['Database', 'app']]) {
      const field = input(label); field.value = value; field.listeners.get('input')();
    }
  };
  await workbench.commands.executeCommand('rocketbrain.desktop.newDataSourceDialog');
  button('MySQL').click(); await flush(); enter('First');
  descendants(dialog()).find(child => child.attributes.get('aria-label') === 'Add data source').click();
  await flush(); button('MariaDB').click(); await flush(); enter('Second');
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored.size, 1);
  assert.equal(descendants(dialog()).some(child => String(child.textContent || '').includes('1 of 2 changes were applied')), true);
  assert.equal(descendants(dialog()).some(child => String(child.textContent || '').includes('Second source failed')), true);
  button('Cancel').click(); await flush();
  assert.equal(dialog(), undefined);
});

test('first-run Import Settings shows source outcomes and persists manual Settings choice', async () => {
  const profileStorage = new Map();
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const text = () => descendants(workbench.firstRun).map(element => element.textContent).filter(Boolean);
  const click = async label => {
    descendants(workbench.firstRun).find(element => element.tag === 'button' && element.textContent === label).click();
    await flush();
  };
  await flush();
  assert.ok(workbench.firstRun);
  assert.equal(workbench.firstRun.attributes.get('aria-modal'), 'true');
  assert.equal(workbench.root.children.find(child => child.className === 'rb-workbench-style').inert, true);
  const firstChoice = descendants(workbench.firstRun).find(element => element.textContent === 'JetBrains IDEs');
  const secondChoice = descendants(workbench.firstRun).find(element => element.textContent === 'Visual Studio Code');
  assert.equal(workbench.activeElement, firstChoice);
  let blocked = 0;
  const key = (key, shiftKey = false) => workbench.firstRun.listeners.get('keydown')({ key, shiftKey,
    preventDefault() { blocked++; }, stopImmediatePropagation() { blocked++; } });
  key('Tab');
  assert.equal(workbench.activeElement, secondChoice);
  key('Tab', true);
  assert.equal(workbench.activeElement, firstChoice);
  assert.equal(blocked, 4);
  for (const label of ['JetBrains IDEs', 'Visual Studio Code', 'Skip Import', 'Other Options']) {
    assert.ok(text().includes(label));
  }
  await click('JetBrains IDEs');
  assert.ok(text().includes('Choose Exported Code Style…'));
  key('Escape');
  assert.ok(text().includes('Visual Studio Code'));
  await click('JetBrains IDEs');
  assert.equal(profileStorage.has('rocketbrain.workbench.firstRunComplete.java.v1'), false);
  await click('Back');
  await click('Visual Studio Code');
  assert.ok(text().some(value => value.includes('No Visual Studio Code settings profile was found')));
  await click('Back');
  await click('Other Options');
  assert.ok(text().includes('Open Settings'));
  await click('Open Settings');
  assert.equal(workbench.firstRun, undefined);
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.java.v1'), 'true');
  assert.equal(workbench.root.children.find(child => child.className === 'rb-workbench-style').inert, undefined);
  assert.ok(workbench.events.some(event => event[1] === 'rocketbrain.desktop.settingsDialog'));
  assert.equal(workbench.homeEditor.hidden, false);
  const reopened = createWorkbench('intellij', false, 0, [], { profileStorage });
  assert.equal(reopened.firstRun, undefined);
});

test('first-run JetBrains exported code style requires a selected preview and preserves cancellation', async () => {
  const profileStorage = new Map();
  let selectedFile, applied;
  const workbench = createWorkbench('datagrip', false, 0, [], { profileStorage, firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.jetbrainsCodeStyle.chooseAndPreview': () => {
        if (!selectedFile) return undefined;
        return { token: 'review-style', source: 'JetBrains.editorconfig', excluded: 'Other settings are not imported.',
          entries: [
            { key: 'editor.tabSize', label: 'Indent width', value: 4, changed: true },
            { key: 'files.insertFinalNewline', label: 'Final newline', value: true, changed: true },
          ] };
      },
      'rocketbrain.desktop.jetbrainsCodeStyle.apply': (token, keys) => {
        applied = { token, keys };
        return { count: keys.length };
      },
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(element =>
    element.tag === 'button' && element.textContent === label);
  const click = async label => { button(label).click(); await flush(); };
  await click('JetBrains IDEs');
  await click('Choose Exported Code Style…');
  assert.equal(applied, undefined);
  assert.equal(profileStorage.has('rocketbrain.workbench.firstRunComplete.database.v1'), false);
  selectedFile = true;
  await click('Choose Exported Code Style…');
  assert.ok(button('☑ Indent width: 4'));
  await click('☑ Final newline: true');
  assert.ok(button('☐ Final newline: true'));
  await click('Import Selected Settings');
  assert.equal(applied.token, 'review-style');
  assert.deepEqual(Array.from(applied.keys), ['editor.tabSize']);
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.database.v1'), 'true');
  assert.equal(workbench.firstRun, undefined);
});

test('JetBrains first-run and manual import expose detected profiles, older versions, and ZIP review', async () => {
  const profileStorage = new Map();
  let profileCalls = 0, zipCalls = 0, applied = 0;
  const cancelledTokens = [];
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.jetbrainsCodeStyle.sources': () => [
        { id: 'idea', label: 'IntelliJ IDEA 2026.3', older: false },
        { id: 'datagrip-old', label: 'DataGrip 2025.2', older: true },
      ],
      'rocketbrain.desktop.jetbrainsCodeStyle.previewProfile': id => {
        assert.equal(id, 'idea');
        profileCalls++;
        return { token: 'profile-review', source: 'IntelliJ IDEA 2026.3 · Default.xml',
          excluded: 'Only default indentation is supported.',
          entries: [{ key: 'editor.tabSize', label: 'Default indent width', value: 4, changed: true }] };
      },
      'rocketbrain.desktop.jetbrainsCodeStyle.chooseArchiveAndPreview': () => {
        zipCalls++;
        return { token: 'zip-review', source: 'settings.zip · Default.xml',
          excluded: 'Only default indentation is supported.',
          entries: [{ key: 'editor.tabSize', label: 'Default indent width', value: 6, changed: true }] };
      },
      'rocketbrain.desktop.jetbrainsCodeStyle.chooseArchiveComponentsAndPreview': () => ({
        token: 'manual-zip-review', source: 'settings.zip',
        entries: [{ key: 'editor.tabSize', label: 'Default indent width', value: 6, changed: true }],
        components: [{ id: 'code-style', label: 'Code Style', supported: true, note: 'Basic indentation only.' }],
      }),
      'rocketbrain.desktop.jetbrainsCodeStyle.cancel': token => { cancelledTokens.push(token); return true; },
      'rocketbrain.desktop.jetbrainsCodeStyle.apply': (token, keys) => {
        assert.equal(token, 'zip-review');
        assert.deepEqual([...keys], ['editor.tabSize']);
        applied++;
        return { count: 1 };
      },
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(item =>
    item.tag === 'button' && item.textContent === label);
  const click = async label => { assert.ok(button(label), label); button(label).click(); await flush(); };
  await click('JetBrains IDEs');
  assert.ok(button('IntelliJ IDEA 2026.3'));
  assert.equal(button('DataGrip 2025.2'), undefined);
  await click('Other Options');
  assert.ok(button('DataGrip 2025.2'));
  await click('IntelliJ IDEA 2026.3');
  assert.equal(profileCalls, 1);
  assert.ok(button('☑ Default indent width: 4'));
  assert.equal(applied, 0);
  await click('Back');
  assert.deepEqual(cancelledTokens, ['profile-review']);
  await click('Choose Exported Settings ZIP…');
  assert.equal(zipCalls, 1);
  assert.ok(button('☑ Default indent width: 6'));
  await click('Import Selected Settings');
  assert.equal(applied, 1);
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.java.v1'), 'true');
  assert.equal(workbench.firstRun, undefined);
  await workbench.commands.executeCommand('rocketbrain.desktop.importSettingsDialog');
  await flush();
  assert.ok(button('☑ Code Style'));
  await click('Cancel');
  assert.equal(workbench.firstRun, undefined);
  assert.equal(applied, 1);
  assert.deepEqual(cancelledTokens, ['profile-review', 'zip-review', 'manual-zip-review']);
});

test('late JetBrains preview cannot reopen a left view or replace a newer review', async () => {
  const pending = [];
  const cancelled = [];
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage: new Map(), firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.jetbrainsCodeStyle.sources': () => [
        { id: 'idea', label: 'IntelliJ IDEA 2026.3', older: false },
      ],
      'rocketbrain.desktop.jetbrainsCodeStyle.previewProfile': () =>
        new Promise(resolve => pending.push(resolve)),
      'rocketbrain.desktop.jetbrainsCodeStyle.chooseArchiveAndPreview': () =>
        new Promise(resolve => pending.push(resolve)),
      'rocketbrain.desktop.jetbrainsCodeStyle.cancel': token => { cancelled.push(token); return true; },
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(item =>
    item.tag === 'button' && item.textContent === label);
  const click = async label => { assert.ok(button(label), label); button(label).click(); await flush(); };
  const preview = (token, value) => ({ token, source: token, excluded: '',
    entries: [{ key: 'editor.tabSize', label: 'Default indent width', value, changed: true }] });
  const key = name => workbench.firstRun.listeners.get('keydown')({ key: name,
    preventDefault() {}, stopImmediatePropagation() {} });

  await click('JetBrains IDEs');
  await click('IntelliJ IDEA 2026.3');
  assert.equal(pending.length, 1);
  await click('Back');
  pending[0](preview('back-token', 2));
  await flush();
  assert.ok(button('Visual Studio Code'));
  assert.deepEqual(cancelled, ['back-token']);

  await click('JetBrains IDEs');
  await click('IntelliJ IDEA 2026.3');
  key('Escape');
  pending[1](preview('escape-token', 3));
  await flush();
  assert.ok(button('Visual Studio Code'));
  assert.deepEqual(cancelled, ['back-token', 'escape-token']);

  await click('JetBrains IDEs');
  await click('IntelliJ IDEA 2026.3');
  await click('Choose Exported Settings ZIP…');
  pending[3](preview('newer-token', 6));
  await flush();
  assert.ok(button('☑ Default indent width: 6'));
  pending[2](preview('older-token', 4));
  await flush();
  assert.ok(button('☑ Default indent width: 6'));
  assert.equal(button('☑ Default indent width: 4'), undefined);
  assert.deepEqual(cancelled, ['back-token', 'escape-token', 'older-token']);
});

test('first-run Visual Studio Code settings have a review step before application', async () => {
  const profileStorage = new Map();
  let appliedKeys;
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.settingsImport.sources': () => [{ id: 'code', label: 'Visual Studio Code' }],
      'rocketbrain.desktop.settingsImport.preview': id => {
        assert.equal(id, 'code');
        return { token: 'review-1', source: 'Visual Studio Code', excluded: 'Keybindings are left out.',
          entries: [
            { key: 'editor.fontSize', value: 15, previous: 13, changed: true },
            { key: 'editor.tabSize', value: 4, changed: true },
            { key: 'editor.wordWrap', value: 'off', previous: 'off', changed: false },
          ] };
      },
      'rocketbrain.desktop.settingsImport.apply': (token, keys) => {
        assert.equal(token, 'review-1');
        appliedKeys = keys;
        return { count: 1 };
      },
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const text = () => descendants(workbench.firstRun).map(element => element.textContent).filter(Boolean);
  const click = async label => {
    descendants(workbench.firstRun).find(element => element.tag === 'button' && element.textContent === label).click();
    await flush();
  };
  await click('Visual Studio Code');
  await flush();
  assert.ok(text().includes('Choose a profile to review before importing.'));
  await click('Visual Studio Code');
  assert.equal(appliedKeys, undefined);
  assert.ok(text().some(value => value.startsWith('☑ editor.fontSize: 15')));
  assert.ok(text().includes('Keybindings are left out.'));
  assert.equal(profileStorage.has('rocketbrain.workbench.firstRunComplete.java.v1'), false);
  await click('☑ editor.fontSize: 15 (was 13)');
  assert.ok(text().some(value => value.startsWith('☐ editor.fontSize: 15')));
  assert.equal(descendants(workbench.firstRun).find(element =>
    element.tag === 'button' && element.textContent === '☐ editor.fontSize: 15 (was 13)').attributes.get('aria-pressed'), 'false');
  await click('Import Editor Settings');
  assert.deepEqual([...appliedKeys], ['editor.tabSize']);
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.java.v1'), 'true');
  assert.equal(workbench.firstRun, undefined);
  assert.ok(workbench.events.some(event => event[0] === 'info' && event[1].includes('1 editor settings')));
});

test('VS Code import Back, Escape, Skip and manual Cancel discard each preview token', async () => {
  const cancelled = [];
  let serial = 0;
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage: new Map(), firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.settingsImport.sources': () => [{ id: 'code', label: 'Visual Studio Code profile' }],
      'rocketbrain.desktop.settingsImport.preview': () => ({ token: `review-${++serial}`,
        source: 'Visual Studio Code', excluded: '',
        entries: [{ key: 'editor.fontSize', value: 15, changed: true }] }),
      'rocketbrain.desktop.settingsImport.cancel': token => { cancelled.push(token); return true; },
      'rocketbrain.desktop.settingsImport.apply': () => { throw Error('cancelled review must not apply'); },
      'rocketbrain.desktop.jetbrainsCodeStyle.chooseArchiveComponentsAndPreview': () => undefined,
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(item =>
    item.tag === 'button' && item.textContent === label);
  const click = async label => { assert.ok(button(label), label); button(label).click(); await flush(); };
  const escape = async () => { workbench.firstRun.listeners.get('keydown')({ key: 'Escape',
    preventDefault() {}, stopImmediatePropagation() {} }); await flush(); };

  await click('Visual Studio Code');
  await click('Visual Studio Code profile');
  await click('Back');
  assert.deepEqual(cancelled, ['review-1']);
  await click('Visual Studio Code profile');
  await escape();
  assert.ok(button('Visual Studio Code'));
  assert.deepEqual(cancelled, ['review-1', 'review-2']);
  await click('Visual Studio Code');
  await click('Visual Studio Code profile');
  await click('Continue without Import');
  assert.equal(workbench.firstRun, undefined);
  assert.deepEqual(cancelled, ['review-1', 'review-2', 'review-3']);

  await workbench.commands.executeCommand('rocketbrain.desktop.importSettingsDialog');
  await flush();
  assert.equal(workbench.firstRun, undefined);
  assert.deepEqual(cancelled, ['review-1', 'review-2', 'review-3']);
});

test('late VS Code preview cannot replace a newer review after Back or another request', async () => {
  const pending = [], cancelled = [];
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage: new Map(), firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.settingsImport.sources': () => [{ id: 'code', label: 'Visual Studio Code profile' }],
      'rocketbrain.desktop.settingsImport.preview': () => new Promise(resolve => pending.push(resolve)),
      'rocketbrain.desktop.settingsImport.cancel': token => { cancelled.push(token); return true; },
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(item =>
    item.tag === 'button' && item.textContent === label);
  const click = async label => { assert.ok(button(label), label); button(label).click(); await flush(); };
  const preview = (token, size) => ({ token, source: 'Visual Studio Code', excluded: '',
    entries: [{ key: 'editor.fontSize', value: size, changed: true }] });

  await click('Visual Studio Code');
  await click('Visual Studio Code profile');
  await click('Back');
  pending[0](preview('left-view', 13)); await flush();
  assert.ok(button('Visual Studio Code'));
  assert.deepEqual(cancelled, ['left-view']);

  await click('Visual Studio Code');
  await click('Visual Studio Code profile');
  await click('Visual Studio Code profile');
  pending[2](preview('newer', 16)); await flush();
  assert.ok(button('☑ editor.fontSize: 16 (was unset)'));
  pending[1](preview('older', 14)); await flush();
  assert.equal(button('☑ editor.fontSize: 14 (was unset)'), undefined);
  assert.deepEqual(cancelled, ['left-view', 'older']);
  await click('Back');
  assert.deepEqual(cancelled, ['left-view', 'older', 'newer']);
});

test('cancelled VS Code apply cannot reopen its review or finish first-run setup', async () => {
  let rejectApply;
  const cancelled = [];
  const profileStorage = new Map();
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.settingsImport.sources': () => [{ id: 'code', label: 'Visual Studio Code profile' }],
      'rocketbrain.desktop.settingsImport.preview': () => ({ token: 'in-flight',
        source: 'Visual Studio Code', excluded: '',
        entries: [{ key: 'editor.fontSize', value: 15, changed: true }] }),
      'rocketbrain.desktop.settingsImport.apply': () => new Promise((resolve, reject) => { rejectApply = reject; }),
      'rocketbrain.desktop.settingsImport.cancel': token => { cancelled.push(token); return true; },
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(item =>
    item.tag === 'button' && item.textContent === label);
  const click = async label => { assert.ok(button(label), label); button(label).click(); await flush(); };
  await click('Visual Studio Code');
  await click('Visual Studio Code profile');
  await click('Import Editor Settings');
  assert.equal(typeof rejectApply, 'function');
  await click('Back');
  assert.deepEqual(cancelled, ['in-flight']);
  rejectApply(Error('The settings preview was cancelled.'));
  await flush();
  assert.ok(button('Visual Studio Code profile'));
  assert.equal(button('Import Editor Settings'), undefined);
  assert.equal(profileStorage.has('rocketbrain.workbench.firstRunComplete.java.v1'), false);
});

test('File Manage IDE Settings reopens import after setup without changing completion', async () => {
  const profileStorage = new Map([
    ['rocketbrain.workbench.firstRunComplete.java.v1', 'true'],
    ['rocketbrain.workbench.firstRunComplete.database.v1', 'true'],
  ]);
  let completionWrites = 0, zipApplies = 0, zipPreviews = 0;
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.jetbrainsCodeStyle.chooseArchiveComponentsAndPreview': () => ({
        token: `manual-${++zipPreviews}`, source: 'settings.zip',
        entries: [{ key: 'editor.tabSize', label: 'Indent width', value: 4, changed: true }],
        components: [
          { id: 'code-style', label: 'Code Style', supported: true, note: 'Basic indentation only.' },
          { id: 'global-data-sources', label: 'Database: global data sources', supported: false,
            note: 'Present but unavailable.' },
        ],
      }),
      'rocketbrain.desktop.jetbrainsCodeStyle.applyArchiveComponents': (token, components) => {
        assert.equal(token, 'manual-2');
        assert.deepEqual([...components], ['code-style']);
        zipApplies++;
        return { count: 1, components: ['code-style'] };
      },
    } });
  await flush();
  assert.equal(workbench.firstRun, undefined);
  assert.ok(workbench.menus.some(row => row.id === 'file' &&
    row.item.submenu?.id === 'RocketbrainFileManageIdeSettingsMenu'));
  assert.ok(workbench.menus.some(row => row.id?.id === 'RocketbrainFileManageIdeSettingsMenu' &&
    row.item.command?.id === 'rocketbrain.desktop.importSettingsDialog'));
  const previousSet = profileStorage.set.bind(profileStorage);
  profileStorage.set = (key, value) => {
    if (String(key).startsWith('rocketbrain.workbench.firstRunComplete.')) completionWrites++;
    return previousSet(key, value);
  };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(item =>
    item.tag === 'button' && item.textContent === label);
  const click = async label => { assert.ok(button(label), label); button(label).click(); await flush(); };
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.importSettingsDialog'), true);
  await flush();
  assert.ok(workbench.firstRun);
  assert.equal(workbench.firstRun.attributes.get('aria-modal'), 'true');
  assert.ok(descendants(workbench.firstRun).some(item => item.textContent === 'Select Components to Import'));
  assert.ok(button('☑ Code Style'));
  assert.equal(button('☐ Database: global data sources (unavailable)').disabled, true);
  assert.ok(button('Cancel'));
  assert.equal(button('Skip Import'), undefined);
  await click('Cancel');
  assert.equal(workbench.firstRun, undefined);
  assert.equal(zipApplies, 0);

  await workbench.commands.executeCommand('rocketbrain.desktop.importSettingsDialog');
  await flush();
  await click('OK');
  assert.equal(zipApplies, 1);
  assert.ok(button('Done'));
  assert.ok(descendants(workbench.firstRun).some(item =>
    String(item.textContent || '').includes('1 supported editor settings were imported')));
  await click('Done');
  assert.equal(workbench.firstRun, undefined);
  assert.equal(completionWrites, 0);
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.java.v1'), 'true');
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.database.v1'), 'true');
  const reopened = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true });
  await flush();
  assert.equal(reopened.firstRun, undefined);
});

test('late manual ZIP preview is discarded after Cancel without changing first-run state', async () => {
  const profileStorage = new Map([['rocketbrain.workbench.firstRunComplete.java.v1', 'true']]);
  const cancelled = [];
  let resolvePreview;
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.jetbrainsCodeStyle.chooseArchiveComponentsAndPreview': () =>
        new Promise(resolve => { resolvePreview = resolve; }),
      'rocketbrain.desktop.jetbrainsCodeStyle.cancel': token => { cancelled.push(token); return true; },
    } });
  assert.equal(await workbench.commands.executeCommand('rocketbrain.desktop.importSettingsDialog'), true);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const cancel = descendants(workbench.firstRun).find(item => item.tag === 'button' && item.textContent === 'Cancel');
  assert.ok(cancel);
  cancel.click(); await flush();
  assert.equal(workbench.firstRun, undefined);
  resolvePreview({ token: 'late-manual', source: 'settings.zip', entries: [], components: [] });
  await flush();
  assert.deepEqual(cancelled, ['late-manual']);
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.java.v1'), 'true');
});

test('manual database ZIP Apply holds its staged dialog until the global save finishes', async () => {
  const profileStorage = new Map([['rocketbrain.workbench.firstRunComplete.database.v1', 'true']]);
  let finishApply;
  const workbench = createWorkbench('datagrip', false, 0, [], { profileStorage, firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.jetbrainsCodeStyle.chooseArchiveComponentsAndPreview': () => ({
        token: 'database-zip', source: 'settings.zip', entries: [],
        components: [
          { id: 'global-data-sources', label: 'Database: global data sources', supported: true,
            note: 'One source requires local credentials.' },
          { id: 'drivers', label: 'Database: drivers', supported: true,
            note: 'One driver description.' },
        ],
      }),
      'rocketbrain.desktop.jetbrainsCodeStyle.applyArchiveComponents': (_token, components) => {
        assert.deepEqual([...components], ['global-data-sources', 'drivers']);
        return new Promise(resolve => { finishApply = resolve; });
      },
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(item =>
    item.tag === 'button' && item.textContent === label);
  await workbench.commands.executeCommand('rocketbrain.desktop.importSettingsDialog');
  await flush();
  assert.ok(button('☑ Database: global data sources'));
  assert.ok(button('☑ Database: drivers'));
  button('OK').click(); await flush();
  assert.equal(typeof finishApply, 'function');
  assert.equal(button('Cancel'), undefined);
  assert.equal(button('OK'), undefined);
  finishApply({ count: 2, sources: 1, drivers: 1,
    requiresCredentials: true, components: ['global-data-sources', 'drivers'] });
  await flush();
  assert.ok(button('Done'));
  assert.ok(descendants(workbench.firstRun).some(item =>
    item.textContent?.includes('Enter connection credentials locally and use Test Connection')));
});

test('manual ZIP cancel reports a rollback failure after the dialog closes', async () => {
  const profileStorage = new Map([['rocketbrain.workbench.firstRunComplete.java.v1', 'true']]);
  let rejectApply;
  const errors = [];
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true,
    onNotificationError: error => errors.push(String(error)),
    externalCommands: {
      'rocketbrain.desktop.jetbrainsCodeStyle.chooseArchiveComponentsAndPreview': () => ({
        token: 'manual-in-flight', source: 'settings.zip',
        entries: [{ key: 'editor.tabSize', label: 'Indent width', value: 4, changed: true }],
        components: [{ id: 'code-style', label: 'Code Style', supported: true, note: 'Basic indentation only.' }],
      }),
      'rocketbrain.desktop.jetbrainsCodeStyle.applyArchiveComponents': () =>
        new Promise((_resolve, reject) => { rejectApply = reject; }),
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(item =>
    item.tag === 'button' && item.textContent === label);
  const click = async label => { assert.ok(button(label), label); button(label).click(); await flush(); };
  await workbench.commands.executeCommand('rocketbrain.desktop.importSettingsDialog');
  await flush();
  await click('OK');
  assert.equal(typeof rejectApply, 'function');
  await click('Cancel');
  rejectApply(Error('Code style import stopped and these settings could not be restored: editor.tabSize.'));
  await flush();
  assert.equal(workbench.firstRun, undefined);
  assert.ok(errors.some(error => error.includes('could not be restored')));
});

test('manual import Escape and mode switch close the dialog without completing the other mode', async () => {
  const profileStorage = new Map([['rocketbrain.workbench.firstRunComplete.java.v1', 'true']]);
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.importSettingsDialog');
  const first = workbench.firstRun;
  first.listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopImmediatePropagation() {} });
  assert.equal(workbench.firstRun, undefined);
  await workbench.commands.executeCommand('rocketbrain.desktop.importSettingsDialog');
  workbench.button('Database Mode').click(); await flush();
  assert.ok(workbench.firstRun, 'the fresh DataGrip mode still requests its first-run choice');
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  assert.ok(descendants(workbench.firstRun).some(item => item.textContent === 'Skip Import'));
  assert.equal(profileStorage.has('rocketbrain.workbench.firstRunComplete.database.v1'), false);
});

test('applied editor settings remain successful when completion storage fails and Retry Save does not reapply', async () => {
  const profileStorage = new Map();
  const errors = [];
  const completionKey = 'rocketbrain.workbench.firstRunComplete.java.v1';
  let failOnce = true, applyCount = 0, fontSize;
  profileStorage.set = (key, value) => {
    if (key === completionKey && failOnce) { failOnce = false; throw Error('write failed'); }
    return Map.prototype.set.call(profileStorage, key, value);
  };
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true,
    onNotificationError: message => errors.push(message),
    externalCommands: {
      'rocketbrain.desktop.settingsImport.sources': () => [{ id: 'code', label: 'Visual Studio Code' }],
      'rocketbrain.desktop.settingsImport.preview': () => ({ token: 'single-use', source: 'Visual Studio Code',
        excluded: '', entries: [{ key: 'editor.fontSize', value: 15, changed: true }] }),
      'rocketbrain.desktop.settingsImport.apply': token => {
        assert.equal(token, 'single-use');
        applyCount++;
        fontSize = 15;
        return { count: 1 };
      }
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(element =>
    element.tag === 'button' && element.textContent === label);
  const click = async label => { button(label).click(); await flush(); };
  await click('Visual Studio Code');
  await click('Visual Studio Code');
  await click('Import Editor Settings');
  await flush();
  assert.equal(fontSize, 15);
  assert.equal(applyCount, 1);
  assert.ok(workbench.firstRun);
  assert.ok(descendants(workbench.firstRun).some(element =>
    String(element.textContent || '').includes('1 editor settings were imported')));
  assert.equal(button('Import Editor Settings'), undefined, 'the consumed preview token is not offered again');
  assert.ok(button('Retry Save'));
  assert.ok(button('Continue This Session'));
  assert.ok(errors.some(message => message.includes('Editor settings were imported')));
  await click('Retry Save');
  assert.equal(profileStorage.get(completionKey), 'true');
  assert.equal(workbench.firstRun, undefined);
  assert.equal(applyCount, 1);
});

test('persistent completion storage failure allows session use and asks again after restart', async () => {
  const profileStorage = new Map();
  const errors = [];
  const completionKey = 'rocketbrain.workbench.firstRunComplete.database.v1';
  profileStorage.set = (key, value) => {
    if (key === completionKey) throw Error('write failed');
    return Map.prototype.set.call(profileStorage, key, value);
  };
  let applyCount = 0;
  const workbench = createWorkbench('datagrip', false, 0, [], { profileStorage, firstRun: true,
    onNotificationError: message => errors.push(message),
    externalCommands: {
      'rocketbrain.desktop.settingsImport.sources': () => [{ id: 'code', label: 'Visual Studio Code' }],
      'rocketbrain.desktop.settingsImport.preview': () => ({ token: 'single-use', source: 'Visual Studio Code',
        excluded: '', entries: [{ key: 'editor.fontSize', value: 15, changed: true }] }),
      'rocketbrain.desktop.settingsImport.apply': () => { applyCount++; return { count: 1 }; }
    } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const button = label => descendants(workbench.firstRun).find(element =>
    element.tag === 'button' && element.textContent === label);
  const click = async label => { button(label).click(); await flush(); };
  await click('Visual Studio Code');
  await click('Visual Studio Code');
  await click('Import Editor Settings');
  await flush();
  assert.ok(errors.some(message => message.includes('Editor settings were imported')));
  await click('Continue This Session');
  assert.equal(workbench.firstRun, undefined);
  assert.equal(profileStorage.has(completionKey), false);
  assert.equal(applyCount, 1);
  workbench.button('Java Mode').click(); await flush();
  assert.ok(workbench.firstRun, 'Java still has its own first-run choice');
  await click('Skip Import');
  workbench.button('Database Mode').click(); await flush();
  assert.equal(workbench.firstRun, undefined, 'the session keeps the completed Database mode usable');
  const reopened = createWorkbench('datagrip', false, 0, [], { profileStorage, firstRun: true });
  await flush();
  assert.ok(reopened.firstRun, 'a new session asks again because completion could not be persisted');
});

test('DataGrip first-run Skip Import exposes a virtual default project and Database Explorer', async () => {
  const profileStorage = new Map();
  const workbench = createWorkbench('datagrip', false, 0, [], { profileStorage, firstRun: true });
  await flush();
  assert.ok(workbench.firstRun);
  const skip = workbench.firstRun.children[0].children.flatMap(child => child.children)
    .flatMap(child => child.children).find(element => element.textContent === 'Skip Import');
  skip.click();
  await flush();
  assert.equal(workbench.firstRun, undefined);
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.database.v1'), 'true');
  assert.equal(workbench.header.children[0].children[0].attributes.get('aria-label'), 'default');
  assert.equal(workbench.databaseHomeEditor.attributes.get('aria-label'), 'Welcome to DataGrip');
  assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain-database');
});

test('first-run choices are independent for Java and DataGrip and survive a mode switch and restart', async () => {
  const profileStorage = new Map();
  const skip = workbench => {
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    descendants(workbench.firstRun).find(item => item.tag === 'button' && item.textContent === 'Skip Import').click();
  };
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true });
  await flush();
  skip(workbench); await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.java.v1'), 'true');
  assert.equal(profileStorage.has('rocketbrain.workbench.firstRunComplete.database.v1'), false);
  workbench.button('Database Mode').click(); await flush();
  assert.ok(workbench.firstRun, 'a fresh DataGrip mode offers its own settings choice');
  skip(workbench); await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.database.v1'), 'true');
  assert.equal(workbench.header.children[0].children[0].attributes.get('aria-label'), 'default');
  workbench.button('Java Mode').click(); await flush();
  assert.equal(workbench.firstRun, undefined);
  const reopened = createWorkbench('datagrip', false, 0, [], { profileStorage, firstRun: true });
  await flush();
  assert.equal(reopened.firstRun, undefined);
  assert.equal(reopened.header.children[0].children[0].attributes.get('aria-label'), 'default');

  const databaseFirstStorage = new Map();
  const databaseFirst = createWorkbench('datagrip', false, 0, [],
    { profileStorage: databaseFirstStorage, firstRun: true });
  await flush();
  skip(databaseFirst); await flush();
  databaseFirst.button('Java Mode').click(); await flush();
  assert.ok(databaseFirst.firstRun, 'Java retains its own first-run choice after DataGrip completion');
});

test('a completed legacy first-run choice keeps both modes ready after upgrade', async () => {
  const profileStorage = new Map([['rocketbrain.workbench.firstRunComplete.v1', 'true']]);
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true });
  await flush();
  assert.equal(workbench.firstRun, undefined);
  workbench.button('Database Mode').click(); await flush();
  assert.equal(workbench.firstRun, undefined);
  assert.equal(workbench.header.children[0].children[0].attributes.get('aria-label'), 'default');
});

test('a first-run choice stays open if its profile completion cannot be saved', async () => {
  const profileStorage = new Map();
  const errors = [];
  profileStorage.set = (key, value) => {
    if (key === 'rocketbrain.workbench.firstRunComplete.database.v1') throw Error('write failed');
    return Map.prototype.set.call(profileStorage, key, value);
  };
  const workbench = createWorkbench('datagrip', false, 0, [], { profileStorage, firstRun: true,
    onNotificationError: message => errors.push(message) });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  descendants(workbench.firstRun).find(item => item.tag === 'button' && item.textContent === 'Skip Import').click();
  await flush();
  assert.ok(workbench.firstRun);
  assert.equal(profileStorage.has('rocketbrain.workbench.firstRunComplete.database.v1'), false);
  assert.ok(errors.some(message => message.includes('could not be saved')));
});

test('a delayed settings source response cannot change the other mode first-run dialog', async () => {
  const profileStorage = new Map();
  let finishSources;
  const workbench = createWorkbench('intellij', false, 0, [], { profileStorage, firstRun: true,
    externalCommands: {
      'rocketbrain.desktop.settingsImport.sources': () => new Promise(resolve => { finishSources = resolve; }),
    } });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const choice = label => descendants(workbench.firstRun)
    .find(item => item.tag === 'button' && item.textContent === label);
  choice('Visual Studio Code').click(); await flush();
  assert.ok(finishSources);
  workbench.button('Database Mode').click(); await flush();
  assert.ok(choice('Skip Import'));
  finishSources([{ id: 'old-source', label: 'Old Java profile' }]);
  await flush();
  assert.equal(descendants(workbench.firstRun).some(item => item.textContent === 'Old Java profile'), false);
  choice('Skip Import').click(); await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.firstRunComplete.database.v1'), 'true');
  assert.equal(profileStorage.has('rocketbrain.workbench.firstRunComplete.java.v1'), false);
});

test('Java custom Terminal and Structure return after the first Database default layout', async () => {
  const { button, profileStorage, visible } = createWorkbench('intellij');
  const click = async label => {
    button(label).listeners.get('click')();
    await flush();
  };
  await flush();
  await click('Terminal');
  await click('Structure');
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
  await click('Database Mode');
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'default');
  assert.equal(visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  assert.equal(visible.has(1), false);
  await click('Java Mode');
  assert.equal(visible.get(2), 'outline');
  assert.equal(visible.get(1), 'terminal');
});

test('a Java Project moved right returns right after Database uses its own default', async () => {
  const { button, kinds, profileStorage, root, visible } = createWorkbench('intellij');
  await flush();
  button('Project').listeners.get('contextmenu')({ clientX: 20, clientY: 70,
    preventDefault() {}, stopPropagation() {} });
  const menu = root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const move = menu.children.find(child => child.children[0]?.textContent === 'Move to');
  move.children[0].listeners.get('mouseenter')();
  move.children[1].children.find(item => item.attributes.get('aria-label') === 'Right')
    .listeners.get('click')();
  await flush();
  assert.equal(kinds.get('workbench.view.extension.rocketbrain'), 2);
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.database'), 'default');
  assert.equal(visible.get(2), 'workbench.view.extension.rocketbrain-database-files');
  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(kinds.get('workbench.view.extension.rocketbrain'), 2);
  assert.equal(visible.get(2), 'workbench.view.extension.rocketbrain');
});

test('mode snapshots are taken before context changes replace the displayed composite', async () => {
  const { button, profileStorage, setStaleVisibleContainer, visible } = createWorkbench('intellij', false, 1, [], {
    onModeContextChange(actual, mode) {
      actual.set(0, mode === 'datagrip' ? 'workbench.view.explorer' : 'workbench.view.search');
    },
  });
  const click = async label => {
    button(label).listeners.get('click')();
    await flush();
  };
  await flush();
  await click('Project');
  await click('Project');
  setStaleVisibleContainer(0, 'workbench.view.explorer');
  await click('Database Mode');
  const javaSnapshot = JSON.parse(profileStorage.get('rocketbrain.workbench.layoutState.java'));
  assert.equal(javaSnapshot.visible.sidebar, 'workbench.view.extension.rocketbrain');
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain-database');

  await click('Files');
  await click('Files');
  setStaleVisibleContainer(0, 'workbench.view.search');
  await click('Java Mode');
  const databaseSnapshot = JSON.parse(profileStorage.get('rocketbrain.workbench.layoutState.database'));
  assert.equal(databaseSnapshot.visible.sidebar, 'workbench.view.extension.rocketbrain-database');
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain');
  await click('Database Mode');
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain-database');
});

test('Default layout returns the primary side bar to the left', async () => {
  const { commands, events } = createWorkbench('intellij', false, 1, [], { sidebarPosition: 1 });
  await flush();
  await commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.ok(events.some(event => event[1] === 'workbench.action.moveSideBarLeft'));
});

test('Java default pane migrates the old 300px width while keeping View resized layouts', async () => {
  const fresh = createWorkbench('intellij', false, 1, [], { workbenchWidth: 1400 });
  await flush();
  assert.equal(fresh.partSizes.get('workbench.parts.sidebar').width, 440);

  const profileStorage = new Map([
    ['rocketbrain.workbench.layout.java', 'default'],
    ['rocketbrain.workbench.defaultSideBarWidth.java', '300'],
  ]);
  const workbench = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']],
    { profileStorage, initialSideBarWidth: 300, workbenchWidth: 1400 });
  await flush();
  assert.equal(workbench.partSizes.get('workbench.parts.sidebar').width, 440,
    'at the paired 1400px viewport the project/editor boundary approaches the IDEA capture');
  assert.equal(profileStorage.get('rocketbrain.workbench.defaultSideBarWidth.java'), '440');
  workbench.partSizes.set('workbench.parts.sidebar', { width: 520, height: 800 });
  workbench.button('Database Mode').click();
  await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
  workbench.button('Java Mode').click();
  await flush();
  assert.equal(workbench.partSizes.get('workbench.parts.sidebar').width, 520);
  await workbench.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(workbench.partSizes.get('workbench.parts.sidebar').width, 440);
});

test('an unnamed View side bar move survives mode switches, restart, and Default reset', async () => {
  const workbench = createWorkbench('intellij');
  const { button, commands, profileStorage, partSizes } = workbench;
  await flush();
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 440);
  await commands.executeCommand('workbench.action.moveSideBarRight');
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.layoutState.java')).sideBarPosition, 1);
  assert.equal(workbench.sidebarPosition, 0, 'DataGrip retains its own left default');
  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.sidebarPosition, 1);
  const restored = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']], { profileStorage });
  await flush();
  assert.equal(restored.sidebarPosition, 1);
  await restored.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(restored.sidebarPosition, 0);
  assert.equal(restored.profileStorage.get('rocketbrain.workbench.layout.java'), 'default');
});

test('an unnamed side bar resize persists before close and restores per mode', async () => {
  const workbench = createWorkbench('intellij');
  const { button, partSizes, profileStorage, windowListeners } = workbench;
  await flush();
  partSizes.set('workbench.parts.sidebar', { width: 415, height: 800 });
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 480);
  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 415);
  partSizes.set('workbench.parts.sidebar', { width: 430, height: 800 });
  windowListeners.get('beforeunload')();
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.layoutState.java')).sizes.sidebar.width, 430);
  const restored = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']], { profileStorage });
  await flush();
  assert.equal(restored.partSizes.get('workbench.parts.sidebar').width, 430);
  await restored.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(restored.partSizes.get('workbench.parts.sidebar').width, 440);
});

test('an unnamed Database side bar resize survives Java and restores after restart', async () => {
  const profileStorage = new Map();
  const workbench = createWorkbench('datagrip', false, 1, [], { profileStorage });
  const { button, partSizes, windowListeners } = workbench;
  await flush();
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 480);
  partSizes.set('workbench.parts.sidebar', { width: 525, height: 800 });
  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 440);
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 525);
  partSizes.set('workbench.parts.sidebar', { width: 540, height: 800 });
  windowListeners.get('beforeunload')();
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.layoutState.database')).sizes.sidebar.width, 540);

  const restored = createWorkbench('datagrip', false, 1,
    [[0, 'workbench.view.extension.rocketbrain-database']], { profileStorage });
  await flush();
  assert.equal(restored.partSizes.get('workbench.parts.sidebar').width, 540);
  await restored.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(restored.partSizes.get('workbench.parts.sidebar').width, 480);
});

test('named layouts save, apply, update sizes, quick switch, and survive a profile restart', async () => {
  const settings = { pick: 'Default' };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  const { commands, kinds, menus, partSizes, profileStorage, root, visible } = workbench;
  await flush();
  const namedMenu = () => menus.filter(({ id }) => id?.id === 'RocketbrainLayoutsMenu').map(({ item }) => item);
  assert.ok(namedMenu().some(item => item.command?.title === 'Default' && item.command.icon?.id === 'check'));
  assert.equal(namedMenu().some(item => item.command?.title === 'Save Changes in Current Layout'), false);
  await commands.executeCommand('rocketbrain.desktop.saveCurrentLayout');
  assert.equal(profileStorage.get('rocketbrain.workbench.namedLayouts.v1'), undefined);

  let pending = commands.executeCommand('rocketbrain.desktop.saveNewLayout');
  await flush();
  assert.equal(layoutDialog(root).dialog.attributes.get('aria-label'), 'Save Current Layout as New');
  layoutDialog(root).action('cancel').click();
  await pending;
  assert.equal(profileStorage.get('rocketbrain.workbench.namedLayouts.v1'), undefined);

  partSizes.set('workbench.parts.sidebar', { width: 360, height: 800 });
  pending = commands.executeCommand('rocketbrain.desktop.saveNewLayout');
  await flush();
  layoutDialog(root).input.value = 'Review';
  layoutDialog(root).action('save').click();
  await pending;
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.namedLayouts.v1'))[0].name, 'Review');
  assert.equal(profileStorage.get('rocketbrain.workbench.activeNamedLayout.java'), 'layout-1');
  assert.ok(namedMenu().some(item => item.title === 'Review' && item.icon?.id === 'check'));
  assert.ok(namedMenu().some(item => item.command?.title === 'Save Changes in Current Layout'));
  assert.equal(menus.some(({ id, item }) => id?.id === 'RocketbrainNamedLayout.java.layout-1' &&
    item.command?.title === 'Delete'), false, 'the active layout cannot be deleted');

  kinds.set('workbench.view.extension.rocketbrain', 2);
  visible.delete(0);
  visible.set(2, 'workbench.view.extension.rocketbrain');
  partSizes.set('workbench.parts.sidebar', { width: 230, height: 800 });
  await commands.executeCommand('rocketbrain.desktop.namedLayout.java.layout-1.apply');
  assert.equal(kinds.get('workbench.view.extension.rocketbrain'), 0);
  assert.equal(visible.get(0), 'workbench.view.extension.rocketbrain');
  assert.equal(partSizes.get('workbench.parts.sidebar').width, 360);

  partSizes.set('workbench.parts.sidebar', { width: 410, height: 800 });
  await commands.executeCommand('rocketbrain.desktop.saveCurrentLayout');
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.namedLayouts.v1'))[0]
    .snapshot.sizes.sidebar.width, 410);
  await commands.executeCommand('rocketbrain.desktop.quickSwitchLayout');
  assert.equal(profileStorage.get('rocketbrain.workbench.activeNamedLayout.java'), '');
  assert.ok(namedMenu().some(item => item.command?.title === 'Default' && item.command.icon?.id === 'check'));
  settings.pick = 'Review';
  await commands.executeCommand('rocketbrain.desktop.quickSwitchLayout');
  assert.equal(profileStorage.get('rocketbrain.workbench.activeNamedLayout.java'), 'layout-1');
  settings.picks = ['Layout', 'Default'];
  await commands.executeCommand('rocketbrain.desktop.quickSwitchScheme');
  assert.deepEqual(workbench.events.filter(event => event[0] === 'pick').slice(-2)
    .map(event => event[1]), ['Quick Switch Scheme', 'Layout']);
  assert.equal(profileStorage.get('rocketbrain.workbench.activeNamedLayout.java'), '');
  settings.pick = 'Review';
  await commands.executeCommand('rocketbrain.desktop.quickSwitchLayout');

  const restored = createWorkbench('intellij', false, 1,
    [[0, 'workbench.view.extension.rocketbrain']], { profileStorage });
  await flush();
  assert.equal(restored.partSizes.get('workbench.parts.sidebar').width, 410);
  assert.ok(restored.menus.some(({ id, item }) => id?.id === 'RocketbrainLayoutsMenu' &&
    item.title === 'Review' && item.icon?.id === 'check'));
});

test('named layout rename and delete use cancelable dialogs and stay within their mode', async () => {
  const { button, commands, menus, profileStorage, root } = createWorkbench('intellij');
  await flush();
  let pending = commands.executeCommand('rocketbrain.desktop.saveNewLayout');
  await flush();
  layoutDialog(root).input.value = 'Daily';
  layoutDialog(root).action('save').click();
  await pending;

  pending = commands.executeCommand('rocketbrain.desktop.namedLayout.java.layout-1.rename');
  await flush();
  layoutDialog(root).dialog.listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  await pending;
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.namedLayouts.v1'))[0].name, 'Daily');

  pending = commands.executeCommand('rocketbrain.desktop.namedLayout.java.layout-1.rename');
  await flush();
  layoutDialog(root).input.value = 'Focused';
  layoutDialog(root).action('save').click();
  await pending;
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.namedLayouts.v1'))[0].name, 'Focused');

  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(menus.some(({ id, item }) => id?.id === 'RocketbrainLayoutsMenu' &&
    item.title === 'Focused'), false);
  pending = commands.executeCommand('rocketbrain.desktop.saveNewLayout');
  await flush();
  layoutDialog(root).input.value = 'Focused';
  layoutDialog(root).action('save').click();
  await pending;
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.namedLayouts.v1')).length, 2);

  await commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.ok(menus.some(({ id, item }) => id?.id === 'RocketbrainNamedLayout.database.layout-1' &&
    item.command?.title === 'Delete'));
  pending = commands.executeCommand('rocketbrain.desktop.namedLayout.database.layout-1.delete');
  await flush();
  layoutDialog(root).action('cancel').click();
  await pending;
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.namedLayouts.v1')).length, 2);
  pending = commands.executeCommand('rocketbrain.desktop.namedLayout.database.layout-1.delete');
  await flush();
  layoutDialog(root).action('delete').click();
  await pending;
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.namedLayouts.v1')).length, 1);
  assert.equal(JSON.parse(profileStorage.get('rocketbrain.workbench.namedLayouts.v1'))[0].mode, 'java');
});

test('named Java and Database layouts restore their own side bar position', async () => {
  const workbench = createWorkbench('intellij');
  const { button, commands, root } = workbench;
  const save = async name => {
    const pending = commands.executeCommand('rocketbrain.desktop.saveNewLayout');
    await flush();
    layoutDialog(root).input.value = name;
    layoutDialog(root).action('save').click();
    await pending;
  };
  await flush();
  await commands.executeCommand('workbench.action.moveSideBarRight');
  await save('Java Right');
  button('Database Mode').listeners.get('click')();
  await flush();
  await commands.executeCommand('workbench.action.moveSideBarLeft');
  await save('Database Left');
  button('Java Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.sidebarPosition, 1);
  button('Database Mode').listeners.get('click')();
  await flush();
  assert.equal(workbench.sidebarPosition, 0);
});

test('Structure stays visible through mode switches after the user opens it', async () => {
  const { button, events } = createWorkbench('intellij', true, 0);
  const click = async label => {
    button(label).listeners.get('click')();
    await flush();
  };
  await flush();
  assert.ok(events.some(event => event[0] === 'hidden' && event[1] === true &&
    event[2] === 'workbench.parts.auxiliarybar'));

  await click('Structure');
  assert.deepEqual(events.at(-1), ['open-view', 'outline']);
  await click('Database Mode');
  await click('Java Mode');
  assert.equal(button('Structure').attributes.get('aria-pressed'), 'true');
  assert.ok(events.some(event => event[0] === 'hidden' && event[1] === true && event[2] === 'workbench.parts.auxiliarybar'));

  await click('Structure');
  assert.deepEqual(events.at(-1), ['hidden', true, 'workbench.parts.auxiliarybar']);
  await click('Database Mode');
  await click('Java Mode');
  assert.equal(button('Structure').attributes.get('aria-pressed'), 'false');
});

test('Structure rail first click opens the right dock for an active Java file', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], {
    activeEditor: { resource: { scheme: 'file', fsPath: 'C:\\project\\Application.java' } },
    outlineDirectOpenFails: true,
  });
  await flush();
  assert.equal(workbench.visible.has(2), false);
  workbench.button('Structure').listeners.get('click')();
  await flush();
  assert.ok(workbench.events.some(event => event[0] === 'command' && event[1] === 'outline.focus'));
  assert.equal(workbench.visible.get(2), 'outline');
  assert.equal(workbench.button('Structure').attributes.get('aria-pressed'), 'true');
});

test('a fresh Java profile closes the stock Outline but restores a user-opened Structure', async () => {
  const profileStorage = new Map();
  const first = createWorkbench('intellij', true, 1,
    [[0, 'workbench.view.extension.rocketbrain'], [2, 'outline']], { profileStorage });
  await flush();
  assert.ok(first.events.some(event => event[0] === 'hidden' && event[1] === true &&
    event[2] === 'workbench.parts.auxiliarybar'));
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.java'), 'default');
  first.button('Structure').listeners.get('click')();
  await flush();
  assert.equal(profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
  const restored = createWorkbench('intellij', true, 1,
    [[0, 'workbench.view.extension.rocketbrain'], [2, 'outline']], { profileStorage });
  await flush();
  assert.equal(restored.events.some(event => event[0] === 'hidden' && event[2] === 'workbench.parts.auxiliarybar'), false);
});

test('the native shell preserves Structure restored in an opened project with saved layout', async () => {
  const { events } = createWorkbench('intellij', true, 1, [], { profileStorage: new Map([['rocketbrain.workbench.layout', 'custom']]) });
  await flush();
  assert.equal(events.some(event => event[0] === 'open-view' || event[2] === 'workbench.parts.auxiliarybar'), false);
});

test('the native tool window toggle restores only the open panes and preserves active tools', async () => {
  const { button, commands, events, visible } = createWorkbench();
  const toggle = () => commands.executeCommand('rocketbrain.desktop.toggleToolWindows');
  const click = async label => {
    button(label).listeners.get('click')();
    await flush();
    await flush();
  };
  await flush();
  await flush();
  await click('Version Control');
  await click('Terminal');
  const javaTools = new Map([[0, 'workbench.view.scm'], [1, 'terminal']]);
  assert.deepEqual(visible, javaTools);
  await toggle();
  assert.equal(visible.size, 0);
  assert.deepEqual(events.slice(-3), [
    ['hidden', true, 'workbench.parts.panel'],
    ['hidden', true, 'workbench.parts.sidebar'],
    ['focus-part', 'workbench.parts.editor'],
  ]);
  assert.equal(button('Terminal').attributes.get('aria-pressed'), 'false');
  await toggle();
  assert.deepEqual(visible, javaTools);
  assert.equal(button('Terminal').attributes.get('aria-pressed'), 'true');
  assert.equal(button('Structure').attributes.get('aria-pressed'), 'false');

  await click('Structure');
  await toggle();
  await click('Database Mode');
  const databaseTools = new Map([[0, 'workbench.view.extension.rocketbrain-database'],
    [2, 'workbench.view.extension.rocketbrain-database-files']]);
  assert.deepEqual(visible, databaseTools);
  await toggle();
  assert.equal(visible.size, 0);
  await toggle();
  assert.deepEqual(visible, databaseTools);
  await click('Java Mode');
  assert.equal(button('Structure').attributes.get('aria-pressed'), 'true');
});

test('opening a specific tool after hiding the desktop resets the restore point', async () => {
  const { button, commands, visible } = createWorkbench('datagrip');
  const toggle = () => commands.executeCommand('rocketbrain.desktop.toggleToolWindows');
  await flush();
  await toggle();
  button('Database Output').listeners.get('click')();
  await flush();
  await toggle();
  assert.equal(visible.size, 0);
  await toggle();
  assert.deepEqual(visible, new Map([[1, 'workbench.view.extension.rocketbrain-query-panel']]));
});

test('desktop closes previously restored exclusive native panels', async () => {
  const { events } = createWorkbench('intellij', false, 1, [
    [1, '~remote.forwardedPorts'], [2, 'workbench.panel.chatSidebar'],
  ]);
  await flush();
  assert.deepEqual(events.filter(event => event[0] === 'hidden').slice(-2), [
    ['hidden', true, 'workbench.parts.panel'], ['hidden', true, 'workbench.parts.auxiliarybar'],
  ]);
});

test('the side rail connects each tool button directly to its native view or command', async () => {
  const { button, commands, events, menus, rail, javaTools, javaBottomTools, javaRightTools, databaseTools, statusItems } = createWorkbench();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const toolButton = label => label === 'Documentation' && !javaTools.hidden
    ? descendants(javaBottomTools).find(element => element.attributes.get('aria-label') === label)
    : button(label);
  const click = async label => {
    const target = toolButton(label);
    assert.ok(target, `visible ${label} tool button`);
    target.listeners.get('click')();
    await flush();
    await flush();
  };
  const pressed = label => toolButton(label).attributes.get('aria-pressed');
  await flush();
  await flush();
  assert.equal(rail.tag, 'nav');
  assert.equal(rail.attributes.get('aria-label'), 'Tool windows');
  assert.equal(javaTools.hidden, false);
  assert.equal(javaRightTools.hidden, false);
  assert.equal(databaseTools.hidden, true);
  assert.equal(statusItems.children[0]?.attributes.get('aria-label'), 'Navigation Bar');
  assert.equal(pressed('Project'), 'true');
  await click('Project');
  assert.deepEqual(events.at(-1), ['hidden', true, 'workbench.parts.sidebar']);
  assert.equal(pressed('Project'), 'false');
  await click('Project');
  assert.deepEqual(events.at(-1), ['open-container', 'workbench.view.extension.rocketbrain']);

  const panel = 'workbench.parts.panel';
  const targets = [
    ['Version Control', 'open-container', 'workbench.view.scm', 'workbench.parts.sidebar'],
    ['Structure', 'open-view', 'outline', 'workbench.parts.auxiliarybar'],
    ['Run', 'open-container', 'workbench.view.extension.rocketbrain-java-run', panel],
    ['Git Log', 'open-container', 'workbench.view.extension.rocketbrain-git-log', panel],
    ['Commit', 'open-container', 'workbench.view.extension.rocketbrain-git-commit', 'workbench.parts.sidebar'],
    ['Find', 'open-view', 'rocketbrain.java.findResults', panel],
    ['Documentation', 'open-container', 'workbench.view.extension.rocketbrain-java-documentation', panel],
    ['Problems', 'open-view', 'workbench.panel.markers.view', panel],
    ['Terminal', 'open-view', 'terminal', panel],
  ];
  for (const [label, action, id, part] of targets) {
    await click(label);
    assert.deepEqual(events.at(-1), [action, id]);
    assert.equal(pressed(label), 'true', label);
    await click(label);
    assert.deepEqual(events.at(-1), ['hidden', true, part]);
    assert.equal(pressed(label), 'false');
  }

  for (const [label, id] of [['Maven','workbench.view.extension.rocketbrain-maven-tools'],
    ['Gradle','workbench.view.extension.rocketbrain-gradle-tools']]) {
    await click(label);
    assert.deepEqual(events.at(-1), ['open-container', id]);
    assert.equal(pressed(label), 'true');
    await click(label);
    assert.deepEqual(events.at(-1), ['hidden', true, 'workbench.parts.auxiliarybar']);
    assert.equal(pressed(label), 'false');
  }
  await commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  assert.equal(javaRightTools.hidden, true);
  await commands.executeCommand('rocketbrain.desktop.toggleToolWindowBars');
  assert.equal(javaRightTools.hidden, false);

  await click('More Tools');
  assert.deepEqual(events.at(-2), ['pick', 'Select a tool window',
    ['Project', 'Structure', 'Commit', 'Run', 'Find', 'Documentation', 'Terminal', 'Problems', 'Version Control', 'Git Log', 'Bookmarks', 'Debug', 'Output', 'Services', 'Java Tools', 'Database Explorer', 'Maven', 'Gradle', 'Infrastructure']]);
  assert.deepEqual(events.at(-1), ['open-view', 'terminal']);
  await click('Database Mode');
  assert.equal(javaTools.hidden, true);
  assert.equal(javaRightTools.hidden, true);
  assert.equal(databaseTools.hidden, false);
  assert.ok(menus.some(({ id, item }) => id?.id === 'RocketbrainToolWindowsMenu' &&
    item.command?.title === 'Documentation'));
  assert.equal(pressed('Database Explorer'), 'true');
  await click('Database Explorer');
  assert.deepEqual(events.at(-1), ['hidden', true, 'workbench.parts.sidebar']);
  await click('Database Explorer');
  assert.equal(pressed('Database Explorer'), 'true');
  await click('Database Output');
  assert.ok(events.some(event => event[0] === 'open-container' &&
    event[1] === 'workbench.view.extension.rocketbrain-query-panel'));
  await click('Database Output');
  assert.deepEqual(events.at(-1), ['hidden', true, panel]);
  await click('Documentation');
  assert.deepEqual(events.at(-1), ['open-container', 'workbench.view.extension.rocketbrain-db-documentation']);
  await click('Documentation');
  assert.deepEqual(events.at(-1), ['hidden', true, panel]);
  await click('Files');
  assert.deepEqual(events.at(-1), ['hidden', true, 'workbench.parts.auxiliarybar']);
  await click('Files');
  assert.deepEqual(events.at(-1), ['open-view', 'rocketbrain.dbFiles']);
  await click('More Tools');
  assert.deepEqual(events.at(-1), ['pick', 'Select a tool window', ['Database Explorer', 'Database Output', 'Files', 'Documentation', 'Services', 'TODO', 'Notifications', 'Infrastructure']]);
  assert.equal(descendants(databaseTools).some(item =>
    item.attributes.get('aria-label') === 'Agent Sessions'), false);
});

test('desktop filters native commands at startup and blocks their menus and quick access prefixes', async () => {
  const { commands, events, menuRegistry, quickAccess, startupCommands, root } = createWorkbench();
  await flush();
  assert.deepEqual(startupCommands, ['workbench.action.files.openFolder']);
  const menu = menuRegistry.getMenuItems('any');
  assert.equal(menu.length, 2);
  assert.equal(menu[0].command.id, 'workbench.action.files.openFolder');
  assert.equal(menu[0].alt, undefined);
  assert.equal(menu[1].submenu.id, 'LayoutControlMenu');
  for (const command of exclusiveNativeCommands) {
    await assert.rejects(commands.executeCommand(command), /not found/);
    assert.equal(events.some(event => event[1] === command), false);
  }
  for (const command of [
    'workbench.action.quickOpen', 'workbench.action.files.openFolder', 'workbench.action.openSettings',
    'workbench.action.terminal.toggleTerminal', 'workbench.action.openView',
    'workbench.action.configureLayout', 'workbench.action.customizeLayout',
    'rocketbrain.searchEverywhere', 'rocketbrain.desktop.checkForUpdates',
  ]) {
    await commands.executeCommand(command);
    if (command === 'workbench.action.openSettings') {
      assert.deepEqual(events.at(-1), ['command', 'rocketbrain.desktop.settingsDialog']);
      const dialog = root.querySelector('.rb-settings-backdrop');
      assert.ok(dialog);
      dialog.children[0].children[0].children[1].click();
    } else assert.deepEqual(events.at(-1), ['command', command]);
  }
  for (const value of ['>show commands', 'ext install Java', 'mcpr resource', '?']) {
    assert.equal(quickAccess.getQuickAccessProvider(value).prefix, '');
  }
  assert.equal(quickAccess.getQuickAccessProvider('view Terminal').prefix, 'view ');
  for (const value of ['#workspace symbol', '@reference', ':42']) {
    assert.equal(quickAccess.getQuickAccessProvider(value).prefix, value[0]);
  }
  assert.deepEqual(Array.from(quickAccess.getQuickAccessProviders(), item => item.prefix), ['', 'view ', '#', '@', ':']);
});

test('the native shell uses real actions and observes workspace and SQL context enablement', async () => {
  const { button, commands, events, menus, updateContext } = createWorkbench('datagrip', false, 1, [], { pick: 'Commit' });
  assert.equal(button('Run SQL').disabled, true);
  updateContext('rocketbrain.sqlToolbarRunnable', true);
  assert.equal(button('Run SQL').disabled, false);
  button('More Database Actions').listeners.get('click')();
  await flush();
  assert.equal(events.some(event => event[1] === 'rocketbrain.commit'), false);
  updateContext('rocketbrain.sqlToolbarPendingTransaction', true);
  button('More Database Actions').listeners.get('click')();
  await flush();
  assert.ok(events.some(event => event[1] === 'rocketbrain.commit'));
  updateContext('isWorkspaceTrusted', false);
  assert.equal(button('Run SQL').disabled, true);
  assert.equal(button('Run Java').disabled, true);
  updateContext('isWorkspaceTrusted', true);
  assert.equal(button('Run Java').disabled, false);

  button('Check for Updates').listeners.get('click')();
  await commands.executeCommand('rocketbrain.java.setup');
  await flush();
  assert.ok(menus.some(({ id, item }) => id === 'file' && item.command?.id === 'rocketbrain.java.setup'));
  assert.ok(menus.some(({ id, item }) => id === 'help' && item.command?.id === 'rocketbrain.desktop.checkForUpdates'));
  assert.ok(menus.some(({ id, item }) => id === 'view' && item.title === 'Tool Windows'));
  assert.ok(menus.some(({ id, item }) => id === 'view' && item.title === 'Quick Switch Scheme'));
  assert.ok(menus.some(({ id, item }) => id?.id === 'RocketbrainQuickSwitchSchemeMenu' &&
    item.command?.id === 'rocketbrain.desktop.quickSwitchLayout' && item.command.title === 'Layout'));
  assert.ok(menus.some(({ id, item }) => id === 'main' && item.title?.original === 'Window' &&
    item.title.mnemonicTitle === '&&Window'));
  assert.ok(events.some(event => event[1] === 'rocketbrain.desktop.checkForUpdates'));
  assert.ok(events.some(event => event[1] === 'rocketbrain.java.setup'));
});

test('recent changes delivers a tracked working-tree pick as its own immutable comparison request', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], {
    externalChanges: [{ id: 'captured-working-tree-choice', label: 'Unopened.java', detail: 'src/Unopened.java' }],
    history: { async getAll() { return []; } }
  });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.recentChanges');
  const picked = workbench.picker.items[0];
  assert.deepEqual([picked.label, picked.description, picked.detail], ['Unopened.java', 'Git Working Tree', 'src/Unopened.java']);
  workbench.picker.selectedItems = [picked];
  workbench.picker.accept();
  assert.deepEqual(workbench.events.at(-1), ['command', 'rocketbrain.desktop.compareRecentWorkingTreeChange', 'captured-working-tree-choice']);
});

test('central Firebird and ClickHouse General forms and CockroachDB TLS fields render in their intended tabs', async () => {
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const adapter = { list: () => [], normalize: profile => structuredClone(profile),
    async test() {}, async save() {}, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine,
        firebirdAdapter: adapter, clickhouseAdapter: adapter, cockroachAdapter: adapter });
      return { sessionId: 'provider-form-test', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'Firebird' });
  await flush();
  assert.equal(session.snapshot().selected.engine, 'firebird');
  assert.equal(button('General').classList.contains('rb-datasources-selected'), true);
  assert.equal(input('Driver').value, 'Firebird (Basic)');
  assert.equal(input('Host').value, '127.0.0.1');
  assert.equal(input('Port').value, '3050');
  assert.equal(input('Database').value, '');
  assert.equal(input('User').value, 'SYSDBA');
  assert.ok(input('Password'));
  assert.ok(descendants(dialog()).some(child => String(child.textContent || '').includes('least-privilege database account')));
  button('SSH/SSL').click(); await flush();
  assert.equal(input('Host'), undefined);
  assert.ok(descendants(dialog()).some(child => String(child.textContent || '').includes('Firebird SSH and TLS settings are unavailable')));
  button('Cancel').click(); await flush();

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'ClickHouse' });
  await flush();
  assert.equal(session.snapshot().selected.engine, 'clickhouse');
  assert.equal(input('Driver').value, 'ClickHouse');
  assert.equal(input('Host').value, '127.0.0.1');
  assert.equal(input('Port').value, '8123');
  assert.equal(input('Database').value, 'default');
  assert.equal(input('User').value, 'default');
  assert.ok(input('Password'));
  button('SSH/SSL').click(); await flush();
  assert.ok(descendants(dialog()).some(child => String(child.textContent || '').includes('ClickHouse SSH and TLS settings are unavailable')));
  button('Cancel').click(); await flush();

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'CockroachDB' });
  await flush();
  assert.equal(session.snapshot().selected.engine, 'cockroach');
  button('SSH/SSL').click(); await flush();
  const tls = input('TLS');
  assert.ok(tls, 'CockroachDB TLS selector must be reachable');
  assert.equal(tls.value, 'loopback');
  tls.value = 'verify-full'; tls.listeners.get('change')(); await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.tlsMode, 'verify-full');
  assert.ok(input('Root CA file'), 'verified TLS must reveal its root CA field');
  button('Cancel').click(); await flush();
});

test('LocalDB setup shows a distinct named-instance form and keeps Test and Apply unavailable', async () => {
  const manager = { list: () => [], async test() { throw Error('unexpected Test'); },
    async save() { throw Error('unexpected Save'); }, async remove() {} };
  const adapter = { list: () => [], normalize: profile => structuredClone(profile),
    async test() { throw Error('LocalDB connection unavailable'); },
    async save() { throw Error('LocalDB connection unavailable'); }, async remove() {} };
  let session;
  const workbench = createWorkbench('datagrip', false, 0, [], { externalCommands: {
    'rocketbrain.connections.dialogOpen'(options) {
      session = createDataSourceDialogSession(manager, { engine: options?.engine, localDbAdapter: adapter });
      return { sessionId: 'localdb-setup-test', ...session.snapshot() };
    },
    'rocketbrain.connections.dialogAction'(request) { return session.dispatch(request); },
    'rocketbrain.connections.localDbInstances'() {
      return { available: true, instances: ['MSSQLLocalDB', 'ReviewedInstance'] };
    }
  } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => dataSourcesBackdrop(workbench)?.children[0];
  const button = label => descendants(dialog()).find(child => child.tag === 'button' && child.textContent === label);
  const input = label => descendants(dialog()).find(child => child.attributes.get('aria-label') === label);

  await workbench.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog',
    { engine: 'Microsoft SQL Server LocalDB' });
  await flush();
  assert.equal(session.snapshot().selected.engine, 'localdb');
  assert.equal(input('Instance').value, 'MSSQLLocalDB');
  assert.equal(input('Authentication').value, 'windows');
  assert.equal(input('Host'), undefined);
  assert.equal(input('Port'), undefined);
  assert.equal(input('URL').value, '');
  assert.equal(input('URL').readOnly, true);
  assert.equal(button('Test Connection').disabled, true);
  assert.equal(button('Apply').disabled, true);
  assert.equal(button('OK').disabled, true);
  button('Find instances').click(); await flush(); await flush();
  assert.equal(input('Instance').tag, 'select');
  assert.ok(descendants(dialog()).some(child => String(child.textContent || '').includes('2 local instances found')));
  button('URL only').click(); await flush(); await flush();
  assert.equal(session.snapshot().selected.profile.connectionType, 'url-only');
  assert.notEqual(input('URL').readOnly, true);
  assert.equal(input('Instance'), undefined);
  button('Cancel').click(); await flush();
  assert.equal(manager.list().length, 0);
});

test('IntelliJ Home export routes open the observed dialogs and empty HTML export closes cleanly', async () => {
  const workbench = createWorkbench('intellij', false, 0);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = selector => workbench.root.querySelector(selector)?.children[0];
  const button = (root, label) => descendants(root).find(child => child.tag === 'button' && child.textContent === label);

  await workbench.commands.executeCommand('rocketbrain.desktop.exportFilesToHtml');
  const html = dialog('.rb-html-export-backdrop');
  assert.equal(html.attributes.get('aria-label'), 'Export to HTML');
  assert.deepEqual(descendants(html).filter(child => child.tag === 'input' && child.type === 'radio')
    .map(child => [child.value, child.disabled]),
  [['file', true], ['selection', true], ['directory', true]]);
  assert.deepEqual(descendants(html).filter(child => child.tag === 'input' && child.type === 'checkbox')
    .map(child => child.parentElement.children[1].textContent),
  ['Include subdirectories', 'Show line numbers', 'Generate hyperlinks to classes',
    'Open generated HTML in browser']);
  button(html, 'Export').click(); await flush();
  assert.equal(dialog('.rb-html-export-backdrop'), undefined,
    'the original empty Home closes without generating a file');

  await workbench.commands.executeCommand('rocketbrain.desktop.exportProjectToEclipse');
  const eclipse = dialog('.rb-eclipse-export-backdrop');
  assert.equal(eclipse.attributes.get('aria-label'), 'Export to Eclipse');
  assert.match(descendants(eclipse).find(child => child.className === 'rb-eclipse-export-message').textContent,
    /Modules cannot be exported/);
  button(eclipse, 'OK').click();
  assert.equal(dialog('.rb-eclipse-export-backdrop'), undefined);

  const project = createWorkbench('intellij', false, 1, [],
    { workspaceFolders: [{ uri: { scheme: 'file', path: '/project' } }] });
  const projectFile = project.menuRegistry.getMenuItems('file').filter(item =>
    !item.when || item.when.evaluate({ getValue: key => project.contextValue(key) }));
  assert.ok(projectFile.some(item => item.title === 'Export' &&
    item.submenu.id === 'RocketbrainHomeExportMenu'),
  'the same documented File > Export route remains available after a Java project opens');
  await project.commands.executeCommand('rocketbrain.desktop.exportProjectToEclipse');
  const projectEclipse = project.root.querySelector('.rb-eclipse-export-backdrop').children[0];
  assert.match(descendants(projectEclipse).find(child => child.className === 'rb-eclipse-export-message').textContent,
    /not available yet/,
    'a project must not be told it has no content roots when conversion is unimplemented');
  const database = createWorkbench('datagrip', false, 1);
  const databaseFile = database.menuRegistry.getMenuItems('file').filter(item =>
    !item.when || item.when.evaluate({ getValue: key => database.contextValue(key) }));
  assert.equal(databaseFile.some(item => item.title === 'Export' &&
    item.submenu.id === 'RocketbrainHomeExportMenu'), false,
  'Java export is not injected into DataGrip File');
});

test('HTML export from a Java editor writes escaped static output without replacing existing files', async () => {
  const writes = [], folders = [], external = [];
  const model = { uri: { scheme: 'file', path: '/project/Main.java' },
    getFullModelRange: () => ({ startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 26 }),
    getValue: () => '<script>alert(1)</script>' };
  const editor = { getModel: () => model, getSelection: () => ({ isEmpty: () => true }),
    _getViewModel: () => ({ getRichTextToCopy: () => ({ html: '<span>RICH_ONLY</span>' }) }) };
  const files = { models: [], onDidResolve: () => ({dispose(){}}), onDidChangeDirty: () => ({dispose(){}}),
    onDidSave: () => ({dispose(){}}), onDidRevert: () => ({dispose(){}}),
    onDidRemove: () => ({dispose(){}}), onDidSaveError: () => ({dispose(){}}) };
  const workbench = createWorkbench('intellij', false, 1, [], { activeTextEditorControl: editor,
    textFileService: { files, async create(operations) { writes.push(...operations); } },
    fileService: { onDidFilesChange: () => ({dispose(){}}),
      async createFolder(folder) { folders.push(folder); } },
    nativeHostService: {windowId: 1, async getWindows() {return [];},
      async openExternal(uri) {external.push(uri); return true;} } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.exportFilesToHtml');
  const dialog = workbench.root.querySelector('.rb-html-export-backdrop').children[0];
  const output = descendants(dialog).find(child => child.attributes.get('aria-label') === 'Output directory');
  output.value = '/export';
  const lines = descendants(dialog).find(child => child.tag === 'input' && child.type === 'checkbox' &&
    child.parentElement.children[1].textContent === 'Show line numbers');
  lines.checked = true;
  const browser = descendants(dialog).find(child => child.tag === 'input' && child.type === 'checkbox' &&
    child.parentElement.children[1].textContent === 'Open generated HTML in browser');
  browser.checked = true;
  descendants(dialog).find(child => child.tag === 'button' && child.textContent === 'Export').click();
  await flush(); await flush();
  assert.equal(folders.length, 1);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].resource.path, '/export/Main.java.html');
  assert.equal(writes[0].options.overwrite, false);
  assert.match(writes[0].value, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(writes[0].value, /counter\(line\)/);
  assert.match(writes[0].value, /class="rb-html-line"/);
  assert.doesNotMatch(writes[0].value, /RICH_ONLY/,
    'numbered export uses explicit lines even when the editor offers rich HTML');
  assert.equal(external.length, 1);
  assert.ok(external[0].endsWith('/Main.java.html'), 'the generated HTML is sent to the system opener');
  assert.equal(workbench.root.querySelector('.rb-html-export-backdrop'), undefined);
});

test('HTML export reports a browser open failure after saving the file', async () => {
  const writes = [], errors = [];
  const model = { uri: { scheme: 'file', path: '/project/Main.java' },
    getFullModelRange: () => ({}), getValue: () => 'class Main {}' };
  const editor = { getModel: () => model, getSelection: () => ({ isEmpty: () => true }),
    _getViewModel: () => null };
  const files = { models: [], onDidResolve: () => ({dispose(){}}),
    onDidChangeDirty: () => ({dispose(){}}), onDidSave: () => ({dispose(){}}),
    onDidRevert: () => ({dispose(){}}), onDidRemove: () => ({dispose(){}}),
    onDidSaveError: () => ({dispose(){}}) };
  const workbench = createWorkbench('intellij', false, 1, [], { activeTextEditorControl: editor,
    textFileService: { files, async create(operations) { writes.push(...operations); } },
    fileService: { onDidFilesChange: () => ({dispose(){}}), async createFolder() {} },
    notificationService: { error: text => errors.push(String(text)), info() {}, warn() {} },
    nativeHostService: { windowId: 1, async getWindows() { return []; },
      async openExternal() { throw new Error('browser unavailable'); } } });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.exportFilesToHtml');
  const dialog = workbench.root.querySelector('.rb-html-export-backdrop').children[0];
  descendants(dialog).find(child => child.attributes.get('aria-label') === 'Output directory').value = '/export';
  descendants(dialog).find(child => child.tag === 'input' && child.type === 'checkbox' &&
    child.parentElement.children[1].textContent === 'Open generated HTML in browser').checked = true;
  descendants(dialog).find(child => child.tag === 'button' && child.textContent === 'Export').click();
  await flush(); await flush();
  assert.equal(writes.length, 1);
  assert.equal(workbench.root.querySelector('.rb-html-export-backdrop'), undefined);
  assert.match(errors.join('\n'), /HTML was exported, but the browser could not be opened/);
});
