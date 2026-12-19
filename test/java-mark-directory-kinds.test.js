'use strict';

// Every Mark Directory As row of a module kept in an IntelliJ IDEA module file (docs/desktop-03970-mark-directory-kinds.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL, fileURLToPath } = require('node:url');
const test = require('node:test');
const { applyImlLayout, setFolderInModuleFile } = require('../src/java/iml-layout');
const { folderRole } = require('../src/java/folder-roles');
const { registerProjectStructure } = require('../src/java/project-structure-vscode');

// The module file of ps-observe, as IntelliJ IDEA 2026.3 kept it.
const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<module type="JAVA_MODULE" version="4">', '  <component name="NewModuleRootManager" inherit-compiler-output="true">',
  '    <exclude-output />', '    <content url="file://$MODULE_DIR$">', '      <sourceFolder url="file://$MODULE_DIR$/src" isTestSource="false" />',
  '      <sourceFolder url="file://$MODULE_DIR$/test" isTestSource="true" />', '      <sourceFolder url="file://$MODULE_DIR$/resources" type="java-resource" />',
  '      <excludeFolder url="file://$MODULE_DIR$/build" />', '    </content>', '    <orderEntry type="inheritedJdk" />', '    <orderEntry type="sourceFolder" forTests="false" />',
  '  </component>', '</module>', ''];
const misc = '<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n  <component name="ProjectRootManager" version="2" languageLevel="JDK_21" default="true">\n    <output url="file://$PROJECT_DIR$/out" />\n  </component>\n</project>\n';
function project(t, eol = '\n') {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-mark-kinds-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const folder of ['.idea', 'src', 'test', 'resources', 'build', 'lib', 'out/production', 'src/demo']) fs.mkdirSync(path.join(root, folder), { recursive: true });
  fs.writeFileSync(path.join(root, '.idea', 'misc.xml'), misc);
  fs.writeFileSync(path.join(root, 'shop.iml'), lines.join(eol));
  return { root, file: path.join(root, 'shop.iml'), at: (...parts) => path.join(root, ...parts) };
}
const replaced = (from, to) => lines.map(line => line === from ? to : line).filter(line => line !== null);
const inserted = (after, line) => lines.flatMap(item => item === after ? [item, line] : [item]);

test('each row writes the line IntelliJ IDEA 2026.3 wrote, where it wrote it', t => {
  const { file, at } = project(t), read = () => fs.readFileSync(file, 'utf8'), resources = lines[7], build = lines[8];
  const reset = () => fs.writeFileSync(file, lines.join('\n'));
  for (const [kind, attrs] of [['test', 'isTestSource="true"'], ['resource', 'type="java-resource"'], ['testResource', 'type="java-test-resource"'], ['generated', 'isTestSource="false" generated="true"']]) {
    reset();
    assert.equal(setFolderInModuleFile(file, at('lib'), kind), true, kind);
    assert.equal(read(), inserted(resources, `      <sourceFolder url="file://$MODULE_DIR$/lib" ${attrs} />`).join('\n'), kind);
  }
  reset();
  assert.equal(setFolderInModuleFile(file, at('lib'), 'excluded'), true);
  assert.equal(read(), inserted(build, '      <excludeFolder url="file://$MODULE_DIR$/lib" />').join('\n'));
  assert.equal(setFolderInModuleFile(file, at('lib'), 'excluded'), false, 'already excluded');
  assert.equal(setFolderInModuleFile(file, at('lib'), 'notExcluded'), true);
  assert.equal(read(), lines.join('\n'));
  // A root changes its line in place; Excluded takes it out and adds the excluded folder after the last one.
  assert.equal(setFolderInModuleFile(file, at('src'), 'test'), true);
  assert.equal(read(), replaced(lines[5], '      <sourceFolder url="file://$MODULE_DIR$/src" isTestSource="true" />').join('\n'));
  assert.equal(setFolderInModuleFile(file, at('src'), 'resource'), true);
  assert.equal(read(), replaced(lines[5], '      <sourceFolder url="file://$MODULE_DIR$/src" type="java-resource" />').join('\n'));
  assert.equal(setFolderInModuleFile(file, at('src'), 'resource'), false, 'nothing to change');
  reset();
  assert.equal(setFolderInModuleFile(file, at('src'), 'excluded'), true);
  assert.equal(read(), inserted(build, '      <excludeFolder url="file://$MODULE_DIR$/src" />').filter(line => line !== lines[5]).join('\n'));
  // My choice: a folder the module file excludes loses that line when it becomes a root.
  assert.equal(setFolderInModuleFile(file, at('src'), 'source'), true);
  assert.equal(read(), [...lines.slice(0, 5), ...lines.slice(6, 8), '      <sourceFolder url="file://$MODULE_DIR$/src" isTestSource="false" />', ...lines.slice(8)].join('\n'));
  reset();
  assert.equal(setFolderInModuleFile(file, at('test'), null), true);
  assert.equal(read(), lines.filter(line => line !== lines[6]).join('\n'));
  assert.equal(setFolderInModuleFile(file, at('test'), null), false);
  assert.throws(() => setFolderInModuleFile(file, at('lib'), 'other'), /Choose how to mark/u);
});

test('a module file with CRLF lines keeps them', t => {
  const { file, at } = project(t, '\r\n');
  assert.equal(setFolderInModuleFile(file, at('src', 'demo'), 'excluded'), true);
  assert.equal(fs.readFileSync(file, 'utf8'), inserted(lines[8], '      <excludeFolder url="file://$MODULE_DIR$/src/demo" />').join('\r\n'));
});

function fixture(t) {
  const made = project(t), { root } = made, uri = pathToFileURL(root).href, commands = new Map(), requests = [], errors = [];
  const paths = [made.at('src'), made.at('test')];
  const snapshot = () => ({ projects: [applyImlLayout({ id: 'shop', uri, root, name: 'shop', tool: 'java', buildOnly: false, natures: [], buildFingerprint: 'same', jdk: 'C:\\jdk',
    compliance: '21', sourceRoots: paths.map(folder => ({ path: folder, name: path.relative(root, folder), scope: 'unspecified', generated: false, unavailable: false })),
    outputRoots: [], libraries: [] }, [root])] });
  const java = { async requestWorkspaceCommand(name, args) {
    if (name === 'java.project.getClasspaths') return { classpaths: [], modulepaths: [] };
    requests.push(name);
    if (name === 'java.project.getSettings') return { 'org.eclipse.jdt.ls.core.sourcePaths': [...paths], 'org.eclipse.jdt.ls.core.natureIds': [] };
    if (name === 'java.project.addToSourcePath') paths.push(fileURLToPath(args[0]));
    else if (name === 'java.project.removeFromSourcePath') paths.splice(paths.indexOf(fileURLToPath(args[0])), 1);
    return { status: true };
  } };
  const vscode = { workspace: { isTrusted: true }, Uri: { file: fsPath => ({ fsPath }) }, window: { async showErrorMessage(message) { errors.push(message); } },
    commands: { registerCommand(name, handler) { commands.set(name, handler); return { dispose() { commands.delete(name); } }; } } };
  const registration = registerProjectStructure(vscode, { getSnapshot: snapshot, refresh: snapshot, workspaceRoots: () => [root], java, state: { get() {}, async update() {} } });
  t.after(() => registration.dispose());
  const mark = (as, ...parts) => commands.get('rocketbrain.java.markDirectory')(as, { resourceUri: { scheme: 'file', fsPath: made.at(...parts) } });
  const role = (...parts) => folderRole(snapshot().projects, made.at(...parts));
  return { ...made, paths, requests, errors, mark, role, text: () => fs.readFileSync(made.file, 'utf8') };
}

test('the rows change the Java engine for compiled roots and the module file for every row', async t => {
  const f = fixture(t), engine = () => f.paths.map(folder => path.basename(folder));
  // Test Sources Root on a plain folder: the engine compiles it, the module file says it is a test root, and so does the Project view.
  assert.deepEqual(await f.mark('test', 'lib'), { status: 'marked', directory: f.at('lib') });
  assert.deepEqual(engine(), ['src', 'test', 'lib']);
  assert.match(f.text(), /<sourceFolder url="file:\/\/\$MODULE_DIR\$\/lib" isTestSource="true" \/>/u);
  assert.equal(f.role('lib').role, 'test');
  // Unmark as Test Sources Root takes it out of both.
  await f.mark('unmark', 'lib');
  assert.deepEqual([engine(), f.text()], [['src', 'test'], lines.join('\n')]);
  // Resources Root on the source root: no longer compiled, the line changes in place.
  await f.mark('resource', 'src');
  assert.deepEqual(engine(), ['test']);
  assert.match(f.text(), /<sourceFolder url="file:\/\/\$MODULE_DIR\$\/src" type="java-resource" \/>/u);
  assert.equal(f.role('src').role, 'resource');
  await f.mark('source', 'src');
  assert.deepEqual(engine(), ['test', 'src']);
  assert.match(f.text(), /<sourceFolder url="file:\/\/\$MODULE_DIR\$\/src" isTestSource="false" \/>/u);
  // Excluded and Not Excluded only change the module file.
  const before = f.requests.length;
  await f.mark('excluded', 'lib');
  assert.equal(f.role('lib').role, 'excluded');
  await f.mark('notExcluded', 'lib');
  assert.equal(f.role('lib').role, 'plain');
  // Unmark as Resources Root of a root only the module file has.
  await f.mark('unmark', 'resources');
  assert.equal(f.role('resources').role, 'plain');
  assert.equal(f.requests.slice(before).some(name => /SourcePath$/u.test(name)), false);
  // The compiler output is not a folder the module file excludes by name.
  assert.equal(await f.mark('notExcluded', 'out'), undefined);
  assert.equal(await f.mark('unmark', 'lib'), undefined);
  assert.deepEqual(f.errors, ['The directory changed. Open the menu again.', 'The directory changed. Open the menu again.']);
});

test('in a module with a module file every row of the submenu is on, Not Excluded only on a folder it excludes by name', () => {
  const { createWorkbench } = require('./support/desktop-workbench-harness.js');
  const workbench = createWorkbench('intellij'), { menuRegistry: registry } = workbench;
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const values = viewItem => ({ view: 'rocketbrain.project', viewItem });
  const context = viewItem => ({ getValue: key => key in values(viewItem) ? values(viewItem)[key] : workbench.contextValue(key) });
  const rows = (menu, viewItem) => registry.getMenuItems(menu).filter(item => !item.when || item.when.evaluate(context(viewItem)))
    .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
  const marks = viewItem => {
    const submenu = rows('view-item-context', viewItem).find(item => item.submenu !== undefined && title(item) === 'Mark Directory As').submenu;
    return rows(submenu, viewItem).map(item => `${title(item)}${item.command?.precondition?.evaluate(context(viewItem)) === false ? ' (off)' : ''}` +
      `${item.command ? '' : ' (no command)'}`);
  };
  const kinds = 'rocketbrain.project.directory.mark-';
  assert.deepEqual(marks(`${kinds}plain.marks.kinds`), ['Sources Root', 'Test Sources Root', 'Resources Root', 'Test Resources Root', 'Generated Sources Root', 'Excluded']);
  assert.deepEqual(marks(`${kinds}source.marks.kinds.source`), ['Test Sources Root', 'Resources Root', 'Test Resources Root', 'Generated Sources Root', 'Excluded', 'Unmark as Sources Root']);
  assert.deepEqual(marks(`${kinds}test.marks.kinds.source`), ['Sources Root', 'Resources Root', 'Test Resources Root', 'Generated Sources Root', 'Excluded', 'Unmark as Test Sources Root']);
  assert.deepEqual(marks(`${kinds}resource.kinds`), ['Sources Root', 'Test Sources Root', 'Test Resources Root', 'Excluded', 'Unmark as Resources Root']);
  assert.deepEqual(marks(`${kinds}testResource.kinds`), ['Sources Root', 'Test Sources Root', 'Resources Root', 'Excluded', 'Unmark as Test Resources Root']);
  assert.deepEqual(marks(`${kinds}excluded.marks.kinds`), ['Sources Root', 'Test Sources Root', 'Resources Root', 'Test Resources Root', 'Generated Sources Root', 'Not Excluded']);
  // The compiler output stays as it is.
  assert.ok(marks(`${kinds}excluded.marks`).every(row => row.endsWith(' (off)')));
  assert.deepEqual(marks(`${kinds}inside.marks.kinds.source`), ['Excluded']);
  // Build rows and the module rows still follow the folder.
  assert.ok(rows('view-item-context', `${kinds}source.marks.kinds.source`).some(item => /^Rebuild/u.test(title(item))));
  assert.ok(rows('view-item-context', `${kinds}plain.marks.kinds.content.root`).some(item => /^Build Module/u.test(title(item))));
});
