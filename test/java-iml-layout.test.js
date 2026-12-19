'use strict';

// The folders an IntelliJ IDEA module file marks, for a module the Java engine reads as a plain folder (docs/desktop-03910-iml-layout.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { imlLayout, applyImlLayout } = require('../src/java/iml-layout');
const { folderRole } = require('../src/java/folder-roles');

function project(t, files) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-iml-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    if (text !== null) fs.writeFileSync(path.join(root, name), text);
  }
  return root;
}
const misc = '<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n  <component name="ProjectRootManager" version="2" languageLevel="JDK_21" default="true">\n    <output url="file://$PROJECT_DIR$/out" />\n  </component>\n</project>\n';
const imlText = body => `<?xml version="1.0" encoding="UTF-8"?>\n<module type="JAVA_MODULE" version="4">\n${body}\n</module>\n`;
const roots = `  <component name="NewModuleRootManager" inherit-compiler-output="true">
    <exclude-output />
    <content url="file://$MODULE_DIR$">
      <sourceFolder url="file://$MODULE_DIR$/src" isTestSource="false" />
      <sourceFolder url="file://$MODULE_DIR$/test" isTestSource="true" />
      <sourceFolder url="file://$MODULE_DIR$/resources" type="java-resource" />
      <sourceFolder url="file://$MODULE_DIR$/fixtures" type="java-test-resource" />
      <excludeFolder url="file://$MODULE_DIR$/made" />
    </content>
    <orderEntry type="inheritedJdk" />
    <orderEntry type="sourceFolder" forTests="false" />
    <orderEntry type="library" scope="TEST" name="checks" level="project" />
  </component>`;

test('the module file names its roots, its excluded folders and the project output it keeps out', t => {
  const root = project(t, { '.idea/misc.xml': misc, 'shop.iml': imlText(roots), 'src/A.java': 'class A {}\n' });
  const layout = imlLayout(root, [root]);
  assert.equal(layout.file, path.join(root, 'shop.iml'));
  assert.deepEqual(layout.roots, [{ path: path.join(root, 'src'), kind: 'source' }, { path: path.join(root, 'test'), kind: 'test' },
    { path: path.join(root, 'resources'), kind: 'resource' }, { path: path.join(root, 'fixtures'), kind: 'testResource' }]);
  assert.deepEqual([layout.excluded, layout.outputs], [[path.join(root, 'made')], [path.join(root, 'out')]]);
});

test('a module keeps out its own output and nothing outside its folder', t => {
  const own = imlText(`  <component name="NewModuleRootManager" inherit-compiler-output="false">
    <output url="file://$MODULE_DIR$/classes" />
    <output-test url="file://$MODULE_DIR$/test-classes" />
    <exclude-output />
    <content url="file://$MODULE_DIR$">
      <sourceFolder url="file://$MODULE_DIR$/src" isTestSource="false" />
      <sourceFolder url="file://$PROJECT_DIR$/elsewhere" isTestSource="true" />
    </content>
  </component>`);
  const root = project(t, { '.idea/misc.xml': misc, 'web/web.iml': own, 'web/src': null });
  const layout = imlLayout(path.join(root, 'web'), [root]);
  assert.deepEqual(layout.roots, [{ path: path.join(root, 'web', 'src'), kind: 'source' }]);
  assert.deepEqual([layout.excluded, layout.outputs], [[], [path.join(root, 'web', 'classes'), path.join(root, 'web', 'test-classes')]]);
  // Inheriting the project output, the module folder of web doesn't hold it.
  fs.writeFileSync(path.join(root, 'web', 'web.iml'), imlText(roots));
  assert.deepEqual(imlLayout(path.join(root, 'web'), [root]).excluded, [path.join(root, 'web', 'made')]);
  assert.deepEqual(imlLayout(path.join(root, 'web'), [root]).outputs, []);
});

test('no layout for a folder with a build file, two module files or a file that is not a module', t => {
  const root = project(t, { 'one.iml': imlText(roots), 'pom.xml': '<project/>\n' });
  assert.equal(imlLayout(root, [root]), null);
  fs.rmSync(path.join(root, 'pom.xml')); fs.writeFileSync(path.join(root, 'two.iml'), imlText(roots));
  assert.equal(imlLayout(root, [root]), null);
  fs.rmSync(path.join(root, 'two.iml')); fs.writeFileSync(path.join(root, 'one.iml'), '<!DOCTYPE module>\n<module/>\n');
  assert.equal(imlLayout(root, [root]), null);
  fs.writeFileSync(path.join(root, 'one.iml'), '<project/>\n');
  assert.equal(imlLayout(root, [root]), null);
});

test('Mark Directory As reads a test root, a resource root and an excluded folder from the module file', t => {
  const root = project(t, { '.idea/misc.xml': misc, 'shop.iml': imlText(roots), 'src/A.java': 'class A {}\n', 'test/ATest.java': 'class ATest {}\n',
    'resources/app.properties': 'a=1\n', 'resources/deep/b.txt': 'b\n', 'out/production/A.class': '', 'lib': null, 'made': null });
  const model = { tool: 'java', root, sourceRoots: [{ path: path.join(root, 'src'), scope: 'unspecified' }, { path: path.join(root, 'test'), scope: 'unspecified' }] };
  applyImlLayout(model, [root]);
  assert.deepEqual(model.sourceRoots.map(item => item.scope), ['unspecified', 'test']);
  assert.deepEqual(model.moduleRoots, [{ path: path.join(root, 'resources'), kind: 'resource' }, { path: path.join(root, 'fixtures'), kind: 'testResource' }]);
  const role = folder => folderRole([model], path.join(root, folder));
  // kinds: the module file can take every Mark Directory As row, except for the compiler output and the folders in it.
  assert.deepEqual(role('src'), { role: 'source', marks: true, kinds: true, generated: false });
  assert.deepEqual(role('test'), { role: 'test', marks: true, kinds: true, generated: false });
  assert.deepEqual(role('resources'), { role: 'resource', marks: false, kinds: true, generated: false });
  assert.deepEqual(role(path.join('resources', 'deep')), { role: 'inside', marks: true, kinds: true });
  assert.deepEqual(role('out'), { role: 'excluded', marks: true, kinds: false });
  assert.deepEqual(role(path.join('out', 'production')), { role: 'excluded', marks: true, kinds: false });
  assert.deepEqual(role('made'), { role: 'excluded', marks: true, kinds: true });
  assert.deepEqual(role('lib'), { role: 'plain', marks: true, kinds: true });
  assert.deepEqual(role('.'), { role: 'plain', marks: true, kinds: true, content: true });
});

test('Project Structure lists the roots of the module file and only the folders it excludes by name', t => {
  const { publicProject } = require('../src/java/project-structure-vscode');
  const root = project(t, { '.idea/misc.xml': misc, 'shop.iml': imlText(roots), 'src/A.java': 'class A {}\n', 'test': null, 'resources': null, 'out': null, 'made': null });
  const model = applyImlLayout({ id: 'shop', uri: 'file:///shop', tool: 'java', root, name: path.basename(root), sourceRoots: [{ path: path.join(root, 'src'), scope: 'unspecified' },
    { path: path.join(root, 'test'), scope: 'unspecified' }], outputRoots: [], libraries: [] }, [root]);
  const shown = publicProject(model, [root], [model]);
  assert.equal(shown.name, 'shop');
  assert.deepEqual(shown.sourceRoots.map(item => [path.relative(root, item.path), item.kind]),
    [['src', 'source'], ['test', 'test'], ['resources', 'resource'], ['fixtures', 'testResource']]);
  assert.deepEqual(shown.excluded, [path.join(root, 'made')]);
  // The Project view still keeps the output out.
  assert.equal(folderRole([model], path.join(root, 'out')).role, 'excluded');
});

test('a Maven module and a module with no module file stay as the Java engine reads them', t => {
  const root = project(t, { '.idea/misc.xml': misc, 'shop.iml': imlText(roots), 'test': null });
  const maven = { tool: 'maven', root, sourceRoots: [{ path: path.join(root, 'test'), scope: 'unspecified' }] };
  assert.equal(applyImlLayout(maven, [root]).sourceRoots[0].scope, 'unspecified');
  assert.equal(maven.moduleRoots, undefined);
  fs.rmSync(path.join(root, 'shop.iml'));
  const plain = { tool: 'java', root, sourceRoots: [{ path: path.join(root, 'test'), scope: 'unspecified' }] };
  assert.equal(applyImlLayout(plain, [root]).sourceRoots[0].scope, 'unspecified');
  assert.equal(folderRole([plain], path.join(root, 'out'))?.role, 'plain');
});

test('Sources Root and Unmark as Sources Root write the sourceFolder line where IntelliJ IDEA put it', t => {
  const { markInModuleFile } = require('../src/java/iml-layout');
  const first = imlText(roots);
  const root = project(t, { '.idea/misc.xml': misc, 'shop.iml': first, 'lib': null, 'web/web.iml': imlText('  <component name="NewModuleRootManager">\n    <content url="file://$MODULE_DIR$" />\n  </component>'), 'web/api': null });
  const file = path.join(root, 'shop.iml'), read = () => fs.readFileSync(file, 'utf8');
  assert.equal(markInModuleFile(file, path.join(root, 'lib'), true, [root]), true);
  assert.equal(read(), first.replace('      <excludeFolder', '      <sourceFolder url="file://$MODULE_DIR$/lib" isTestSource="false" />\n      <excludeFolder'));
  assert.equal(markInModuleFile(file, path.join(root, 'lib'), true, [root]), false);
  assert.equal(markInModuleFile(file, path.join(root, 'lib'), false, [root]), true);
  assert.equal(read(), first);
  assert.equal(markInModuleFile(file, path.join(root, 'lib'), false, [root]), false);
  assert.equal(markInModuleFile(file, path.join(path.dirname(root), 'elsewhere'), true, [root]), false);
  // Windows line ends stay, and a content without source folders gets its first one before the excluded folders.
  const crlf = imlText('  <component name="NewModuleRootManager" inherit-compiler-output="true">\n    <content url="file://$MODULE_DIR$">\n      <excludeFolder url="file://$MODULE_DIR$/made" />\n    </content>\n  </component>').replace(/\n/g, '\r\n');
  fs.writeFileSync(file, crlf);
  assert.equal(markInModuleFile(file, path.join(root, 'lib'), true, [root]), true);
  assert.equal(read(), crlf.replace('      <excludeFolder', '      <sourceFolder url="file://$MODULE_DIR$/lib" isTestSource="false" />\r\n      <excludeFolder'));
  // A content written as one element opens to hold the line.
  const web = path.join(root, 'web', 'web.iml');
  assert.equal(markInModuleFile(web, path.join(root, 'web', 'api'), true, [root]), true);
  assert.match(fs.readFileSync(web, 'utf8'), /    <content url="file:\/\/\$MODULE_DIR\$">\n      <sourceFolder url="file:\/\/\$MODULE_DIR\$\/api" isTestSource="false" \/>\n    <\/content>\n  <\/component>/);
});
