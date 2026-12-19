'use strict';

// While a Git merge runs: the banner above a file with conflicts and the branch widget with its two buttons
// (docs/desktop-03830-git-merge-state.md).
const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const listen = () => ({ dispose() {} });
function editorIn(workbench, path) {
  const container = workbench.root.ownerDocument.createElement('div'), view = workbench.root.ownerDocument.createElement('div');
  view.className = 'monaco-editor'; container.append(view);
  let size = { width: 800, height: 600 };
  const editor = { getModel: () => ({ uri: { scheme: 'file', path }, getLanguageId: () => 'java' }), onDidChangeModelLanguage: listen, onDidChangeModelContent: listen, onMouseDown: listen,
    getContainerDomNode: () => container, getLayoutInfo: () => size, layout(dimension) { if (dimension) size = dimension; }, focus() {},
    onDidChangeModel: listen, onDidDispose: listen };
  return { editor, container, size: () => size };
}
const bannerOf = item => item.container.children.find(child => child.className.split(' ').includes('rb-editor-banner'));

for (const mode of ['intellij', 'datagrip']) {
  test(`a file with merge conflicts shows its banner in ${mode === 'intellij' ? 'IntelliJ IDEA' : 'DataGrip'} mode, and the link opens Conflicts`, async () => {
    const controls = [], calls = [];
    const workbench = createWorkbench(mode, false, 1, [], { visibleTextEditorControls: controls, externalCommands: { 'rocketbrain.desktop.git': (...args) => { calls.push(args); } } });
    await flush();
    const dates = editorIn(workbench, '/D:/work/src/Dates.java'), notes = editorIn(workbench, '/D:/work/notes.txt');
    controls.push(dates.editor, notes.editor);
    workbench.updateContext('rocketbrain.git.conflictFiles', ['/d:/work/src/dates.java']);
    const banner = bannerOf(dates);
    assert.ok(banner, 'the file with conflicts has the banner');
    assert.equal(bannerOf(notes), undefined, 'a file without conflicts has none');
    assert.equal(banner.attributes.get('data-state'), 'conflict');
    assert.deepEqual(banner.children.map(child => child.textContent ?? child.className), ['codicon codicon-warning rb-editor-banner-icon', 'File has unresolved merge conflicts', 'Resolve conflicts…']);
    assert.deepEqual({ ...dates.size() }, { width: 800, height: 568 }, 'the editor makes room for it');
    banner.children[2].click();
    await flush(); await flush();
    assert.deepEqual(calls, [['conflicts']]);
    workbench.updateContext('rocketbrain.git.conflictFiles', []);
    assert.equal(bannerOf(dates), undefined, 'the banner goes once the file is merged');
    assert.deepEqual({ ...dates.size() }, { width: 800, height: 600 });
    workbench.dispose();
  });
}

test('a Java file with merge conflicts shows that banner rather than Project JDK is not defined', async () => {
  const controls = [];
  const workbench = createWorkbench('intellij', false, 1, [], { visibleTextEditorControls: controls, externalCommands: { 'rocketbrain.desktop.git': () => {} } });
  await flush();
  const app = editorIn(workbench, '/D:/work/src/App.java');
  controls.push(app.editor);
  workbench.updateContext('rocketbrain.java.sdkBanner', 'jdk');
  assert.equal(bannerOf(app).attributes.get('data-state'), 'jdk');
  workbench.updateContext('rocketbrain.git.conflictFiles', ['/d:/work/src/app.java']);
  assert.equal(app.container.children.filter(child => child.className.split(' ').includes('rb-editor-banner')).length, 1);
  assert.equal(bannerOf(app).attributes.get('data-state'), 'conflict');
  workbench.updateContext('rocketbrain.git.conflictFiles', []);
  assert.equal(bannerOf(app).attributes.get('data-state'), 'jdk');
  workbench.dispose();
});

test('while a merge runs the branch widget says Merging and Resolve Conflicts… and Abort Merge stand after it', async () => {
  const calls = [];
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.desktop.gitBranch': () => ({ label: 'main', available: true }),
    'rocketbrain.desktop.git': (...args) => { calls.push(args); } } });
  await flush();
  workbench.updateContext('rocketbrain.git.merging', false);
  await flush(); await flush();
  const widget = workbench.button('main'), resolve = workbench.button('Resolve Conflicts…'), abort = workbench.button('Abort Merge');
  assert.ok(widget, 'the branch widget names the branch');
  assert.deepEqual([resolve.hidden, abort.hidden], [true, true]);
  assert.equal(widget.children[0].className, 'codicon codicon-source-control');
  workbench.updateContext('rocketbrain.git.merging', true);
  await flush(); await flush();
  assert.equal(widget.attributes.get('aria-label'), 'Merging main');
  assert.equal(widget.children[0].className, 'codicon codicon-warning');
  assert.deepEqual([resolve.hidden, abort.hidden], [false, false]);
  const header = widget.parentElement.children;
  assert.deepEqual([header.indexOf(widget), header.indexOf(resolve), header.indexOf(abort)], [0, 1, 2], 'the two buttons follow the widget');
  resolve.click(); await flush(); await flush();
  abort.click(); await flush(); await flush();
  assert.deepEqual(calls, [['conflicts'], ['abortMerge']]);
  workbench.updateContext('rocketbrain.git.merging', false);
  await flush(); await flush();
  assert.equal(widget.attributes.get('aria-label'), 'main');
  assert.deepEqual([resolve.hidden, abort.hidden], [true, true]);
  workbench.dispose();
});

// IntelliJ IDEA 2026.3 during a merge, right click on a file in the editor and in the Project view: Resolve Conflicts… in a
// group of its own after Rollback…, Abort Merge in the place of Merge…, Rebase… off (docs/desktop-03840-git-context-merge.md).
test('the Git submenu of a file shows Resolve Conflicts… and Abort Merge while a merge runs', async () => {
  const tracked = 'file:///c%3A/work/src/App.java';
  for (const mode of ['intellij', 'datagrip']) {
    const calls = [], workbench = createWorkbench(mode, false, 1, [], { externalCommands: { 'rocketbrain.desktop.git': (...args) => { calls.push(args); } } }), registry = workbench.menuRegistry;
    await flush();
    const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
    const value = (values, key) => key in values ? values[key] : workbench.contextValue(key);
    const shown = (id, values) => registry.getMenuItems(id).filter(item => !item.when || item.when.evaluate({ getValue: key => value(values, key) }))
      .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
    const names = (values, id) => { const items = shown(id, values); return items.map((item, index) => index && item.group !== items[index - 1].group ? ['-', item] : [item]).flat()
      .map(item => item === '-' ? '-' : title(item) + (item.command?.precondition?.evaluate({ getValue: key => value(values, key) }) === false ? ' (off)' : '')); };
    const git = { gitOpenRepositoryCount: 1, 'rocketbrain.git.trackedTabs': [tracked], 'rocketbrain.git.remotes': true, resource: tracked };
    const rows = values => names({ ...git, ...values }, shown('editor-title-context', { ...git, ...values }).find(item => title(item) === 'Git').submenu);
    const middle = list => list.slice(list.indexOf('Rollback… (off)'), list.indexOf('Branches…'));
    assert.deepEqual(middle(rows({})), ['Rollback… (off)', '-', 'Push…', 'Pull…', 'Fetch', '-', 'Merge…', 'Rebase…', '-']);
    assert.deepEqual(middle(rows({ 'rocketbrain.git.merging': true, 'rocketbrain.git.conflicts': true })),
      ['Rollback… (off)', '-', 'Resolve Conflicts…', '-', 'Push…', 'Pull…', 'Fetch', '-', 'Abort Merge', 'Rebase… (off)', '-']);
    // With every file merged the merge still runs: Abort Merge stays and Resolve Conflicts… goes.
    assert.deepEqual(middle(rows({ 'rocketbrain.git.merging': true, 'rocketbrain.git.conflicts': false })),
      ['Rollback… (off)', '-', 'Push…', 'Pull…', 'Fetch', '-', 'Abort Merge', 'Rebase… (off)', '-']);
    const resolve = shown(shown('editor-title-context', { ...git, 'rocketbrain.git.merging': true, 'rocketbrain.git.conflicts': true }).find(item => title(item) === 'Git').submenu,
      { ...git, 'rocketbrain.git.merging': true, 'rocketbrain.git.conflicts': true });
    for (const name of ['Resolve Conflicts…', 'Abort Merge']) await workbench.commands.executeCommand(resolve.find(item => title(item) === name).command.id);
    assert.deepEqual(calls.map(call => call[0]), ['conflicts', 'abortMerge'], 'the rows run the Git window tasks of the main menu rows');
    workbench.dispose();
  }
});

// Code OSS floats Resolve in Merge Editor over a file with conflicts; the originals have the banner instead.
test('no Code OSS button floats over the editor of a file with conflicts', async () => {
  const workbench = createWorkbench('intellij', false, 1, []);
  await flush();
  const registry = workbench.menuRegistry;
  const added = [registry.appendMenuItem('editor-content', { group: 'navigation@-10', command: { id: 'git.openMergeEditor', title: 'Resolve in Merge Editor' } }),
    registry.appendMenuItem('editor-content', { group: 'navigation', command: { id: 'rocketbrain.example.own', title: 'Own' } })];
  assert.deepEqual(registry.getMenuItems('editor-content').map(item => item.command.id), ['rocketbrain.example.own']);
  for (const item of added) item.dispose();
  workbench.dispose();
});
