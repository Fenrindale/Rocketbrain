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
