'use strict';

// Mark File As > Excluded and Cancel Exclusion of a file in a module kept in an IntelliJ IDEA module file
// (docs/desktop-04010-mark-file-excluded.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const test = require('node:test');
const { applyImlLayout } = require('../src/java/iml-layout');
const { fileRole } = require('../src/java/folder-roles');
const { registerProjectStructure } = require('../src/java/project-structure-vscode');

// A module file shaped as IntelliJ IDEA 2026.3 kept the one of ps-observe, with names of this test.
const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<module type="JAVA_MODULE" version="4">', '  <component name="NewModuleRootManager" inherit-compiler-output="true">',
  '    <exclude-output />', '    <content url="file://$MODULE_DIR$">', '      <sourceFolder url="file://$MODULE_DIR$/src" isTestSource="false" />',
  '      <excludeFolder url="file://$MODULE_DIR$/build" />', '    </content>', '    <orderEntry type="inheritedJdk" />', '  </component>', '</module>', ''];

function fixture(t, moduleFile = true) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-mark-file-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const folder of ['src/demo', 'build']) fs.mkdirSync(path.join(root, folder), { recursive: true });
  for (const file of ['notes.txt', 'build/made.txt', 'src/demo/Main.java']) fs.writeFileSync(path.join(root, file), 'text\n');
  if (moduleFile) fs.writeFileSync(path.join(root, 'shelf.iml'), lines.join('\n'));
  const at = (...parts) => path.join(root, ...parts), commands = new Map(), errors = [];
  const snapshot = () => ({ projects: [applyImlLayout({ id: 'shelf', uri: pathToFileURL(root).href, root, name: 'shelf', tool: 'java', buildOnly: false, natures: [],
    buildFingerprint: 'same', jdk: 'C:\\jdk', compliance: '21', sourceRoots: [{ path: at('src'), name: 'src', scope: 'unspecified', generated: false, unavailable: false }],
    outputRoots: [], libraries: [] }, [root])] });
  const vscode = { workspace: { isTrusted: true }, Uri: { file: fsPath => ({ fsPath }) }, window: { async showErrorMessage(message) { errors.push(message); } },
    commands: { registerCommand(name, handler) { commands.set(name, handler); return { dispose() { commands.delete(name); } }; } } };
  const java = { async requestWorkspaceCommand(name) { return name === 'java.project.getClasspaths' ? { classpaths: [], modulepaths: [] } : { status: true }; } };
  const registration = registerProjectStructure(vscode, { getSnapshot: snapshot, refresh: snapshot, workspaceRoots: () => [root], java, state: { get() {}, async update() {} } });
  t.after(() => registration.dispose());
  const mark = (as, ...parts) => commands.get('rocketbrain.java.markFile')(as, { resourceUri: { scheme: 'file', fsPath: at(...parts) } });
  return { at, errors, mark, role: (...parts) => fileRole(snapshot().projects, at(...parts)), text: () => fs.readFileSync(at('shelf.iml'), 'utf8') };
}

test('Excluded writes an excludeFolder line for the file after the other ones, and Cancel Exclusion takes it out', async t => {
  const f = fixture(t);
  assert.deepEqual(f.role('notes.txt'), { kinds: true, excluded: false });
  assert.deepEqual([await f.mark('excluded', 'notes.txt'), f.errors], [{ status: 'marked', file: f.at('notes.txt') }, []]);
  assert.equal(f.text(), [...lines.slice(0, 7), '      <excludeFolder url="file://$MODULE_DIR$/notes.txt" />', ...lines.slice(7)].join('\n'));
  assert.deepEqual(f.role('notes.txt'), { kinds: true, excluded: true });
  // The row is Cancel Exclusion now; Excluded again is refused.
  assert.equal(await f.mark('excluded', 'notes.txt'), undefined);
  assert.deepEqual(await f.mark('notExcluded', 'notes.txt'), { status: 'marked', file: f.at('notes.txt') });
  assert.equal(f.text(), lines.join('\n'));
  assert.equal(await f.mark('notExcluded', 'notes.txt'), undefined);
  // A Java file of a source root is excluded the same way.
  await f.mark('excluded', 'src', 'demo', 'Main.java');
  assert.match(f.text(), /<excludeFolder url="file:\/\/\$MODULE_DIR\$\/src\/demo\/Main\.java" \/>/u);
  // A file in an excluded folder has neither row on.
  assert.deepEqual(f.role('build', 'made.txt'), { kinds: false, excluded: false });
  assert.equal(await f.mark('excluded', 'build', 'made.txt'), undefined);
  assert.deepEqual(f.errors, Array(3).fill('The file changed. Open the menu again.'));
});

test('without a module file the rows stay off', async t => {
  const f = fixture(t, false);
  assert.deepEqual(f.role('notes.txt'), { kinds: false, excluded: false });
  assert.equal(await f.mark('excluded', 'notes.txt'), undefined);
});

test('the Project view menu of a file has Excluded, or Cancel Exclusion for a file the module file excludes', () => {
  const { createWorkbench } = require('./support/desktop-workbench-harness.js');
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: { 'rocketbrain.java.markFile': () => undefined } }), registry = workbench.menuRegistry;
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const context = viewItem => ({ getValue: key => ({ view: 'rocketbrain.project', viewItem })[key] ?? workbench.contextValue(key) });
  const rows = (menu, viewItem) => registry.getMenuItems(menu).filter(item => !item.when || item.when.evaluate(context(viewItem)));
  const marks = viewItem => rows(rows('view-item-context', viewItem).find(item => title(item) === 'Mark File As').submenu, viewItem)
    .map(item => `${title(item)}${item.command?.precondition?.evaluate(context(viewItem)) === false ? ' (off)' : ''}`);
  assert.deepEqual(marks('rocketbrain.project.file.kinds'), ['Excluded']);
  assert.deepEqual(marks('rocketbrain.project.file.kinds.java.source'), ['Excluded']);
  assert.deepEqual(marks('rocketbrain.project.file.kinds.excluded'), ['Cancel Exclusion']);
  assert.deepEqual(marks('rocketbrain.project.file'), ['Excluded (off)']);
});

test('Excluded and Cancel Exclusion get the Project view row they were opened on (0.401.0 installed check)', () => {
  const { createWorkbench } = require('./support/desktop-workbench-harness.js');
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: { 'rocketbrain.java.markFile': () => undefined } }), registry = workbench.menuRegistry;
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const context = viewItem => ({ getValue: key => ({ view: 'rocketbrain.project', viewItem })[key] ?? workbench.contextValue(key) });
  const rows = (menu, viewItem) => registry.getMenuItems(menu).filter(item => !item.when || item.when.evaluate(context(viewItem)));
  const row = { resourceUri: { scheme: 'file', path: '/d:/work/shop/query.txt' } }, ran = [];
  for (const [viewItem, name, as] of [['rocketbrain.project.file.kinds', 'Excluded', 'excluded'], ['rocketbrain.project.file.kinds.excluded', 'Cancel Exclusion', 'notExcluded']]) {
    const item = rows(rows('view-item-context', viewItem).find(entry => title(entry) === 'Mark File As').submenu, viewItem).find(entry => title(entry) === name);
    workbench.commandRegistry.getCommand(item.command.id).handler({ get: () => ({ executeCommand: (...args) => ran.push(args) }) }, row);
    assert.deepEqual(ran.at(-1), ['rocketbrain.java.markFile', as, row]);
  }
});
