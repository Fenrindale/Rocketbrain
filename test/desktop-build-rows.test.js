'use strict';

// Remove Module, Build Module, Rebuild Module and Rebuild in the menu of a folder in the Project view, and Ctrl+Shift+F9 there
// (docs/desktop-03920-build-rows.md).
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { newBindings } = require('../desktop/keyboard-defaults.cjs');
const { projectBuildRows, registerProjectBuildRows, ROWS } = require('../src/java/project-build-rows-vscode');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('the rows after Delete… follow what the folder is to its module, named after the module or the package', async () => {
  const calls = [], workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.workbench.buildModule': (...args) => { calls.push(['build', ...args]); },
    'rocketbrain.java.workbench.rebuildModule': (...args) => { calls.push(['rebuild', ...args]); } } });
  const { menuRegistry: registry } = workbench;
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const values = viewItem => ({ view: 'rocketbrain.project', viewItem });
  const context = viewItem => ({ getValue: key => key in values(viewItem) ? values(viewItem)[key] : workbench.contextValue(key) });
  const names = viewItem => {
    const items = registry.getMenuItems('view-item-context').filter(item => !item.when || item.when.evaluate(context(viewItem)))
      .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
    const list = items.map((item, index) => index && item.group !== items[index - 1].group ? ['-', item] : [item]).flat()
      .map(item => item === '-' ? '-' : `${title(item)}${item.submenu ? ' >' : !item.command?.precondition || item.command.precondition.evaluate(context(viewItem)) ? '' : ' (off)'}`);
    return list.slice(list.indexOf('Optimize Imports'), list.indexOf('Open In >') + 1);
  };
  // The harness gives the address back as it is; the workbench reads the row's address from it.
  const focus = fsPath => { for (const listener of workbench.projectTree.focusListeners) listener({ focus: { resourceUri: { scheme: 'file', toString: () => `file:///d%3A${fsPath.slice(3)}` } }, selection: [] }); };
  await workbench.commands.executeCommand(ROWS, { modules: [['file:///d%3A/work/shop', 'shop'], ['file:///d%3A/work/shop/web', 'web']],
    roots: ['file:///d%3A/work/shop/src', 'file:///d%3A/work/shop/test', 'file:///d%3A/work/shop/resources'] });
  // IntelliJ IDEA 2026.3 on ps-observe: the folder of a module, a source, test or resource root, a package in a root, a plain folder.
  focus('/d:/work/shop');
  assert.deepEqual(names('rocketbrain.project.directory.mark-plain.marks.content.root'),
    ['Optimize Imports', 'Remove Module (off)', '-', "Build Module 'shop'", "Rebuild Module 'shop'", '-', 'Open In >']);
  focus('/d:/work/shop/web');
  assert.deepEqual(names('rocketbrain.project.directory.mark-plain.marks.content'),
    ['Optimize Imports', 'Remove Module (off)', '-', "Build Module 'web'", "Rebuild Module 'web'", '-', 'Open In >']);
  for (const [folder, viewItem] of [['src', 'mark-source.marks.source'], ['test', 'mark-test.marks.source'], ['resources', 'mark-resource.marks']]) {
    focus(`/d:/work/shop/${folder}`);
    assert.deepEqual(names(`rocketbrain.project.directory.${viewItem}`), ['Optimize Imports', 'Delete…', '-', "Rebuild '<default>'", '-', 'Open In >'], folder);
  }
  focus('/d:/work/shop/src/demo/kit');
  assert.deepEqual(names('rocketbrain.project.directory.mark-inside.marks.source'), ['Optimize Imports', 'Delete…', '-', "Rebuild 'demo.kit'", '-', 'Open In >']);
  for (const viewItem of ['mark-plain.marks', 'mark-excluded.marks', 'mark-plain']) {
    focus('/d:/work/shop/lib');
    assert.deepEqual(names(`rocketbrain.project.directory.${viewItem}`), ['Optimize Imports', 'Delete…', '-', 'Open In >'], viewItem);
  }
  // The rows give the folder of the row to the build commands of the Java extension.
  focus('/d:/work/shop/src/demo/kit');
  const rebuild = registry.getMenuItems('view-item-context').find(item => title(item) === "Rebuild 'demo.kit'");
  const folder = { resourceUri: { scheme: 'file', fsPath: 'd:\\work\\shop\\src\\demo\\kit' } };
  await workbench.commands.executeCommand(rebuild.command.id, folder);
  focus('/d:/work/shop');
  const build = registry.getMenuItems('view-item-context').find(item => title(item) === "Build Module 'shop'");
  await workbench.commands.executeCommand(build.command.id, folder);
  assert.deepEqual(calls, [['rebuild', folder], ['build', folder]]);
  workbench.dispose();
});

test('the extension sends the module folders with the names IntelliJ IDEA gives them and the roots', () => {
  const address = file => `file:${file.split(path.sep).join('/')}`, root = path.join(path.sep, 'work', 'shop');
  const projects = [
    { root, name: 'shop-folder', moduleFile: path.join(root, 'shop.iml'), sourceRoots: [{ path: path.join(root, 'src') }, { path: path.join(root, 'gone'), unavailable: true }],
      moduleRoots: [{ path: path.join(root, 'resources'), kind: 'resource' }] },
    { root: path.join(root, 'api'), name: 'api', sourceRoots: [{ path: path.join(root, 'api', 'src', 'main', 'java') }] }];
  assert.deepEqual(projectBuildRows(projects, address), {
    modules: [[address(root), 'shop'], [address(path.join(root, 'api')), 'api']],
    roots: [address(path.join(root, 'src')), address(path.join(root, 'resources')), address(path.join(root, 'api', 'src', 'main', 'java'))] });
  // It sends again only when they change.
  const sent = [], listeners = [];
  const vscode = { Uri: { file: file => ({ toString: () => address(file) }) }, commands: { executeCommand: async (...args) => { sent.push(args); } } };
  let now = projects;
  const registration = registerProjectBuildRows(vscode, { getProjects: () => now, onDidChange: listener => { listeners.push(listener); return { dispose() {} }; } });
  listeners[0]();
  now = projects.slice(1); listeners[0]();
  assert.deepEqual(sent.map(([command, rows]) => [command, rows.modules.length]), [[ROWS, 2], [ROWS, 1]]);
  registration.dispose();
});

test('Ctrl+Shift+F9 in the Project view rebuilds the chosen folder, after Recompile so that it wins there', () => {
  const keys = newBindings.map(([key, command]) => key === 'ctrl+shift+f9' ? command : null).filter(Boolean);
  assert.deepEqual(keys.slice(-2), ['rocketbrain.java.workbench.recompile', 'rocketbrain.project.rebuildSelection']);
  const [, , when] = newBindings.find(([, command]) => command === 'rocketbrain.project.rebuildSelection');
  for (const part of ['rocketbrain.workspaceMode == intellij', 'focusedView == rocketbrain.project', 'listFocus', '!editorTextFocus', '!inDebugMode']) assert.ok(when.includes(part), part);
});
