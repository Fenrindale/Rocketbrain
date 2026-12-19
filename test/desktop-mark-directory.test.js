'use strict';

// Mark Directory As in the Project view (docs/desktop-03880-mark-directory.md): what a folder is to its module, the kind of its
// tree row, and the rows of the submenu for each kind as IntelliJ IDEA 2026.3 showed them.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const test = require('node:test');
const { folderRole } = require('../src/java/folder-roles');
const { ProjectTree } = require('../src/project-tree');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const general = path.resolve('mark-fixture', 'plain');
const maven = path.resolve('mark-fixture', 'built');
const at = (root, ...parts) => path.join(root, ...parts);
const projects = [
  { root: general, tool: 'java', natures: [], outputRoots: [{ path: at(general, 'bin') }],
    sourceRoots: [{ path: at(general, 'src'), scope: 'main' }, { path: at(general, 'test'), scope: 'test' }, { path: at(general, 'gone'), unavailable: true }] },
  { root: maven, tool: 'maven', natures: ['org.eclipse.m2e.core.maven2Nature'], outputRoots: [{ path: at(maven, 'target', 'classes') }],
    sourceRoots: [{ path: at(maven, 'src', 'main', 'java'), scope: 'main' }, { path: at(maven, 'src', 'main', 'resources'), scope: 'main' },
      { path: at(maven, 'src', 'test', 'java'), scope: 'test' }, { path: at(maven, 'src', 'test', 'resources'), scope: 'test' },
      { path: at(maven, 'target', 'generated-sources', 'annotations'), scope: 'main', generated: true }] }
];

test('a folder is a root of its kind, excluded, inside a root or plain to the module that holds it', () => {
  const role = (...parts) => folderRole(projects, path.join(...parts));
  assert.deepEqual(role(general, 'src'), { role: 'source', marks: true, kinds: false, generated: false });
  assert.deepEqual(role(general, 'test'), { role: 'test', marks: true, kinds: false, generated: false });
  assert.deepEqual(role(general, 'src', 'demo'), { role: 'inside', marks: true, kinds: false });
  assert.deepEqual(role(general, 'bin'), { role: 'excluded', marks: true, kinds: false });
  assert.deepEqual(role(general, 'bin', 'demo'), { role: 'excluded', marks: true, kinds: false });
  assert.deepEqual(role(general, 'lib'), { role: 'plain', marks: true, kinds: false });
  assert.deepEqual(role(general, 'gone'), { role: 'plain', marks: true, kinds: false });
  assert.deepEqual(role(general), { role: 'plain', marks: true, kinds: false, content: true });
  assert.deepEqual(role(maven, 'src', 'main', 'resources'), { role: 'resource', marks: false, kinds: false, generated: false });
  assert.deepEqual(role(maven, 'src', 'test', 'resources'), { role: 'testResource', marks: false, kinds: false, generated: false });
  assert.deepEqual(role(maven, 'target'), { role: 'excluded', marks: false, kinds: false });
  assert.deepEqual(role(maven, 'target', 'generated-sources', 'annotations'), { role: 'source', marks: false, kinds: false, generated: true });
  assert.equal(role(path.resolve('mark-fixture', 'elsewhere')), null);
  assert.equal(folderRole(undefined, general), null);
});

test('a folder row of the Project view carries its role before the kind of its place', async () => {
  const uri = fsPath => ({ scheme: 'file', fsPath, toString: () => pathToFileURL(fsPath).href });
  const vscode = { EventEmitter: class { constructor() { this.event = () => ({ dispose() {} }); } fire() {} dispose() {} }, Uri: { file: uri }, FileType: { File: 1, Directory: 2 },
    workspace: { workspaceFolders: [{ uri: uri(general), name: 'plain' }], fs: { stat: async () => { throw Error('none'); } } } };
  const tree = new ProjectTree(vscode, { importedProjects: () => projects, sourceRoots: () => projects[0].sourceRoots });
  const kind = async (...parts) => (await tree.getTreeItem({ contextValue: 'rocketbrain.project.directory', resourceUri: uri(path.join(general, ...parts)) })).contextValue;
  assert.equal(await kind('src'), 'rocketbrain.project.directory.mark-source.marks.source');
  assert.equal(await kind('src', 'demo'), 'rocketbrain.project.directory.mark-inside.marks.source');
  assert.equal(await kind('lib'), 'rocketbrain.project.directory.mark-plain.marks');
  assert.equal(await kind(), 'rocketbrain.project.directory.mark-plain.marks.content.root');
  assert.equal((await tree.getTreeItem({ contextValue: 'rocketbrain.project.file', resourceUri: uri(path.join(general, 'lib', 'a.txt')) })).contextValue, 'rocketbrain.project.file');
  tree.importedProjects = () => [];
  tree.refresh();
  assert.equal(await kind('lib'), 'rocketbrain.project.directory');
});

test('the Mark Directory As rows follow what the folder is, and Sources Root and Unmark as Sources Root run for a general module', () => {
  const workbench = createWorkbench('intellij');
  const { menuRegistry: registry } = workbench;
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const values = viewItem => ({ view: 'rocketbrain.project', viewItem });
  const context = viewItem => ({ getValue: key => key in values(viewItem) ? values(viewItem)[key] : workbench.contextValue(key) });
  const rows = (menu, viewItem) => registry.getMenuItems(menu).filter(item => !item.when || item.when.evaluate(context(viewItem)))
    .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
  const marks = viewItem => {
    const submenu = rows('view-item-context', viewItem).find(item => item.submenu !== undefined && title(item) === 'Mark Directory As').submenu;
    return rows(submenu, viewItem).map(item => `${title(item)}${!item.command?.precondition || item.command.precondition.evaluate(context(viewItem)) ? '' : ' (off)'}`);
  };
  const off = list => list.map(row => `${row} (off)`);
  const roots = ['Sources Root', 'Test Sources Root', 'Resources Root', 'Test Resources Root', 'Generated Sources Root'];
  assert.deepEqual(marks('rocketbrain.project.directory'), off([...roots, 'Excluded']));
  assert.deepEqual(marks('rocketbrain.project.directory.mark-plain.marks'), ['Sources Root', ...off([...roots.slice(1), 'Excluded'])]);
  assert.deepEqual(marks('rocketbrain.project.directory.mark-plain.marks.content.root'), ['Sources Root', ...off([...roots.slice(1), 'Excluded'])]);
  assert.deepEqual(marks('rocketbrain.project.directory.mark-plain'), off([...roots, 'Excluded']));
  assert.deepEqual(marks('rocketbrain.project.directory.mark-source.marks.source'), [...off([...roots.slice(1), 'Excluded']), 'Unmark as Sources Root']);
  assert.deepEqual(marks('rocketbrain.project.directory.mark-source.source'), off([...roots.slice(1), 'Excluded', 'Unmark as Sources Root']));
  assert.deepEqual(marks('rocketbrain.project.directory.mark-test.marks.source'),
    off(['Sources Root', 'Resources Root', 'Test Resources Root', 'Generated Sources Root', 'Excluded', 'Unmark as Test Sources Root']));
  assert.deepEqual(marks('rocketbrain.project.directory.mark-resource'),
    off(['Sources Root', 'Test Sources Root', 'Test Resources Root', 'Excluded', 'Unmark as Resources Root']));
  assert.deepEqual(marks('rocketbrain.project.directory.mark-testResource'),
    off(['Sources Root', 'Test Sources Root', 'Resources Root', 'Excluded', 'Unmark as Test Resources Root']));
  assert.deepEqual(marks('rocketbrain.project.directory.mark-excluded.marks'), off([...roots, 'Not Excluded']));
  assert.deepEqual(marks('rocketbrain.project.directory.mark-inside.marks.source'), off(['Excluded']));
});
