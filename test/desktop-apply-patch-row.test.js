'use strict';

// Apply Patch… in the menu of a patch file in the Project view (docs/desktop-03940-apply-patch-file.md).
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const test = require('node:test');
const { ProjectTree } = require('../src/project-tree');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('a patch file of the Project view has Apply Patch… right after Paste', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: { 'rocketbrain.desktop.git': () => undefined } }), registry = workbench.menuRegistry;
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const values = (viewItem, count) => ({ view: 'rocketbrain.project', viewItem, gitOpenRepositoryCount: count });
  const context = (viewItem, count) => ({ getValue: key => key in values(viewItem, count) ? values(viewItem, count)[key] : workbench.contextValue(key) });
  const shown = (viewItem, count = 1) => registry.getMenuItems('view-item-context').filter(item => !item.when || item.when.evaluate(context(viewItem, count)))
    .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
  const names = (viewItem, count = 1) => {
    const items = shown(viewItem, count);
    const list = items.map((item, index) => index && item.group !== items[index - 1].group ? ['-', item] : [item]).flat()
      .map(item => item === '-' ? '-' : `${title(item)}${item.submenu || !item.command?.precondition || item.command.precondition.evaluate(context(viewItem, count)) ? '' : ' (off)'}`);
    return list.slice(list.indexOf('Copy Path/Reference…'), list.indexOf('Copy Path/Reference…') + 3);
  };
  // IntelliJ IDEA 2026.3 on a patch file of ps-observe: Paste, Apply Patch…, then the line before Find Usages.
  assert.deepEqual(names('rocketbrain.project.file.patch'), ['Copy Path/Reference…', 'Paste', 'Apply Patch…']);
  assert.deepEqual(names('rocketbrain.project.file.patch.source'), ['Copy Path/Reference…', 'Paste', 'Apply Patch…']);
  // Without Git too (docs/desktop-05010-git-and-execute.md).
  assert.deepEqual(names('rocketbrain.project.file.patch', 0), ['Copy Path/Reference…', 'Paste', 'Apply Patch…']);
  assert.equal(names('rocketbrain.project.file').includes('Apply Patch…'), false);
  assert.equal(names('rocketbrain.project.directory.mark-plain.marks').some(row => row.startsWith('Apply Patch')), false);
  // The row gives the file of the row the tree has its focus on to the Git window.
  const patch = { scheme: 'file', fsPath: 'c:\\work\\fix.patch', toString: () => 'file:///c%3A/work/fix.patch' };
  await workbench.commands.executeCommand('rocketbrain.desktop.gitFiles', { roots: ['file:///c%3A/work'], untracked: [], added: [], changed: [] });
  for (const listener of workbench.projectTree.focusListeners) listener({ focus: { resourceUri: patch }, selection: [] });
  const row = shown('rocketbrain.project.file.patch').find(item => title(item) === 'Apply Patch…');
  await workbench.commands.executeCommand(row.command.id, { $treeViewId: 'rocketbrain.project', $treeItemHandle: '0/1' });
  assert.deepEqual(workbench.events.filter(event => event[0] === 'command' && event[1] === 'rocketbrain.desktop.git').at(-1), ['command', 'rocketbrain.desktop.git', 'applyPatch', patch]);
  workbench.dispose();
});

test('a file named .patch or .diff is a patch file of the Project view', async () => {
  const root = path.resolve('apply-patch-fixture');
  const uri = fsPath => ({ scheme: 'file', fsPath, toString: () => pathToFileURL(fsPath).href });
  const vscode = { EventEmitter: class { constructor() { this.event = () => ({ dispose() {} }); } fire() {} dispose() {} }, Uri: { file: uri }, FileType: { File: 1, Directory: 2 },
    workspace: { workspaceFolders: [{ uri: uri(root), name: 'plain' }], fs: { stat: async () => { throw Error('none'); } } } };
  const tree = new ProjectTree(vscode, { importedProjects: () => [], sourceRoots: () => [] });
  const kind = async (name, contextValue = 'rocketbrain.project.file') => (await tree.getTreeItem({ contextValue, resourceUri: uri(path.join(root, name)) })).contextValue;
  assert.deepEqual([await kind('fix.patch'), await kind('Fix.DIFF'), await kind('notes.txt'), await kind('patches', 'rocketbrain.project.directory')],
    ['rocketbrain.project.file.patch', 'rocketbrain.project.file.patch', 'rocketbrain.project.file', 'rocketbrain.project.directory']);
});
