'use strict';

// Find Usages in the Project view menus of a Java file and of a package (docs/desktop-03990-find-usages-row.md).
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const fs = require('node:fs');
const { rowPlace, declaredAt, packageStatementName } = require('../src/java/usage-target');
const { ProjectTree } = require('../src/project-tree');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('the class a Java file is named after and the name in a package statement are where the search starts', () => {
  const text = 'package  shop.cart ;\n\n/** class Basket in a comment */\npublic final class Basket {\n  static class Line {}\n}\nclass Helper {}\n';
  const own = rowPlace(text, 'Basket');
  assert.equal(text.slice(own, own + 6), 'Basket');
  assert.equal(declaredAt(text, own).title, 'shop.cart.Basket');
  assert.equal(rowPlace(text, 'Line'), undefined);
  assert.equal(text.slice(rowPlace(text, 'Helper'), rowPlace(text, 'Helper') + 6), 'Helper');
  assert.equal(rowPlace(text, 'Missing'), undefined);
  const named = rowPlace(text);
  assert.equal(text.slice(named, named + 9), 'shop.cart');
  assert.deepEqual([declaredAt(text, named).kind, declaredAt(text, named).title], ['package', 'shop.cart']);
  assert.equal(rowPlace('class Plain {}\n'), undefined);
});

// The installed 0.399.0 found nothing for a package no file imports; IntelliJ IDEA 2026.3 listed the package statement of each file.
test('the package statement of each Java file of the package counts as a usage of the package', () => {
  const text = '/* package other; */\npackage  shop . cart ;\n\nclass Basket {}\n';
  const [start, end] = packageStatementName(text, 'shop.cart');
  assert.equal(text.slice(start, end), 'shop . cart');
  assert.equal(packageStatementName(text, 'shop'), undefined);
  assert.equal(packageStatementName('package shop.cart.extra;\n', 'shop.cart'), undefined);
  assert.equal(packageStatementName('class Plain {}\n', 'shop.cart'), undefined);
  const search = fs.readFileSync(path.join(__dirname, '../src/java/usage-vscode.js'), 'utf8');
  assert.match(search, /if \(target\.kind === 'package' && own\) \{\n\s+const statements = \[\];\n\s+for \(const file of await collection\.find\('\*\*\/\*\.java',MAX_TEXT_FILES\)\)/u);
  assert.match(search, /packageStatementName\(source,target\.name\)/u);
});

test('a Java file of a source folder says ".java" in the Project view', async () => {
  const root = path.resolve('find-usages-fixture'), source = path.join(root, 'src');
  const vscode = { EventEmitter: class { constructor() { this.event = () => ({ dispose() {} }); } fire() {} dispose() {} },
    workspace: { workspaceFolders: [{ uri: { scheme: 'file', fsPath: root } }], getWorkspaceFolder: () => ({ uri: { scheme: 'file', fsPath: root } }), onDidChangeTextDocument: () => ({ dispose() {} }) } };
  const tree = new ProjectTree(vscode, {});
  tree.sourcePaths = async () => [source];
  const kind = async (file, contextValue = 'rocketbrain.project.file') => (await tree.getTreeItem({ contextValue, resourceUri: { scheme: 'file', fsPath: file } })).contextValue;
  assert.equal(await kind(path.join(source, 'shop', 'Basket.java')), 'rocketbrain.project.file.java.source');
  assert.equal(await kind(path.join(source, 'shop', 'notes.txt')), 'rocketbrain.project.file.source');
  assert.equal(await kind(path.join(root, 'tools', 'Script.java')), 'rocketbrain.project.file');
});

test('Find Usages of a Java file and of a package is on, as in IntelliJ IDEA 2026.3; other rows keep it off', () => {
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: { 'rocketbrain.java.findRowUsages': () => undefined } }), registry = workbench.menuRegistry;
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const context = viewItem => ({ getValue: key => ({ view: 'rocketbrain.project', viewItem })[key] ?? workbench.contextValue(key) });
  const row = viewItem => {
    const item = registry.getMenuItems('view-item-context').filter(entry => !entry.when || entry.when.evaluate(context(viewItem))).find(entry => title(entry) === 'Find Usages');
    assert.equal(item.command.id, 'rocketbrain.java.findRowUsages');
    return !item.command.precondition || item.command.precondition.evaluate(context(viewItem));
  };
  assert.equal(row('rocketbrain.project.file.java.source'), true);
  assert.equal(row('rocketbrain.project.file.typed.java.source'), true);
  assert.equal(row('rocketbrain.project.file.source'), false);
  assert.equal(row('rocketbrain.project.file'), false);
  assert.equal(row('rocketbrain.project.directory.mark-inside.source'), true);
  assert.equal(row('rocketbrain.project.directory.mark-inside.kinds.source'), true);
  assert.equal(row('rocketbrain.project.directory.mark-source.marks.kinds.source'), false);
  assert.equal(row('rocketbrain.project.directory.mark-plain'), false);
});

// Alt+F7 in the Project view (docs/desktop-04210-project-alt-f7.md).
test('Alt+F7 in the Project view runs Find Usages of the focused row where its menu row is on', async () => {
  const { newBindings } = require('../desktop/keyboard-defaults.cjs');
  const bound = newBindings.filter(([key, command]) => key === 'alt+f7' && command === 'rocketbrain.java.findRowUsages');
  assert.equal(bound.length, 1);
  assert.match(bound[0][2], /focusedView == rocketbrain\.project && rocketbrain\.project\.usages$/u);
  assert.match(bound[0][2], /rocketbrain\.workspaceMode == intellij && isWorkspaceTrusted/u);
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: { 'rocketbrain.java.findRowUsages': () => undefined } });
  const focus = contextValue => { for (const listener of workbench.projectTree.focusListeners) listener({ focus: { contextValue, resourceUri: { scheme: 'file', toString: () => 'file:///d%3A/work/shop/src/shop/Till.java' } }, selection: [] }); };
  await workbench.commands.executeCommand('rocketbrain.desktop.projectMains', { rows: [] });
  for (const [contextValue, on] of [['rocketbrain.project.file.java.source', true], ['rocketbrain.project.file.typed.java.source', true],
    ['rocketbrain.project.file.source', false], ['rocketbrain.project.file', false], ['rocketbrain.project.directory.mark-inside.source', true],
    ['rocketbrain.project.directory.mark-inside.kinds.source', true], ['rocketbrain.project.directory.mark-source.marks.kinds.source', false],
    ['rocketbrain.project.directory.mark-plain', false], [undefined, false]]) {
    focus(contextValue);
    assert.equal(workbench.contextValue('rocketbrain.project.usages'), on, String(contextValue));
  }
  // With no row given, the command searches the focused one.
  const navigation = fs.readFileSync(path.join(__dirname, '../src/java/navigation-vscode.js'), 'utf8');
  assert.match(navigation, /const row = item \?\? await Promise\.resolve\(vscode\.commands\.executeCommand\('rocketbrain\.desktop\.projectFocus'\)\)/u);
  assert.match(navigation, /return await usages\.searchRow\(row\);/u);
});
