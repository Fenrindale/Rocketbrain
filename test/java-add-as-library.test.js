'use strict';

// Add as Library… of a JAR file or a folder of JAR files in an IntelliJ IDEA project (docs/desktop-03960-add-as-library.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { addLibrary, holdsJars, imlLibraryJars, libraryPlace } = require('../src/java/iml-libraries');

function project(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-add-library-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(root, ...name.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  return root;
}
const moduleText = (content, entries, eol = '\n') => [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<module type="JAVA_MODULE" version="4">',
  '  <component name="NewModuleRootManager" inherit-compiler-output="true">',
  '    <exclude-output />',
  `    <content url="file://$MODULE_DIR$${content}">`,
  '      <sourceFolder url="file://$MODULE_DIR$/src" isTestSource="false" />',
  '    </content>',
  ...entries,
  '  </component>',
  '</module>', ''].join(eol);
const plainEntries = ['    <orderEntry type="inheritedJdk" />', '    <orderEntry type="sourceFolder" forTests="false" />'];
const files = () => ({
  '.idea/modules.xml': ['<?xml version="1.0" encoding="UTF-8"?>', '<project version="4">', '  <component name="ProjectModuleManager">', '    <modules>',
    '      <module fileurl="file://$PROJECT_DIR$/shop.iml" filepath="$PROJECT_DIR$/shop.iml" />',
    '      <module fileurl="file://$PROJECT_DIR$/web/web.iml" filepath="$PROJECT_DIR$/web/web.iml" />', '    </modules>', '  </component>', '</project>', ''].join('\n'),
  '.idea/libraries/tools.xml': ['<component name="libraryTable">', '  <library name="tools">', '    <CLASSES>', '      <root url="jar://$PROJECT_DIR$/lib/tools.jar!/" />',
    '    </CLASSES>', '    <JAVADOC />', '    <SOURCES />', '  </library>', '</component>', ''].join('\n'),
  'shop.iml': moduleText('', [...plainEntries, '    <orderEntry type="library" name="tools" level="project" />']),
  'web/web.iml': moduleText('', plainEntries),
  'lib/tools.jar': 'jar', 'kits/util.jar': 'jar', 'web/own/web-kit.jar': 'jar', 'drop/tools/x.jar': 'jar', 'drop/deeper/only/y.jar': 'jar'
});

test('the folders that hold a JAR file themselves', t => {
  const root = project(t, files());
  assert.deepEqual(['lib', 'kits', 'drop', 'drop/tools', 'drop/deeper', 'web'].map(folder => holdsJars(path.join(root, ...folder.split('/')))), [true, true, false, true, false, false]);
});

test('Create Library starts with the name of the file or folder and the module it is in', t => {
  const root = project(t, files()), at = (...parts) => path.join(root, ...parts);
  const jar = libraryPlace(at('kits', 'util.jar'), [root]);
  assert.deepEqual({ name: jar.name, module: jar.module, folder: jar.folder, modules: jar.modules.map(item => item.name), taken: jar.taken, projectDir: jar.projectDir },
    { name: 'util', module: 'shop', folder: false, modules: ['shop', 'web'], taken: { project: ['tools'] }, projectDir: root });
  assert.equal(libraryPlace(at('web', 'own', 'web-kit.jar'), [root]).module, 'web');
  // A name already taken gets " (2)", as IntelliJ IDEA 2026.3 suggested for a folder named tools.
  const folder = libraryPlace(at('drop', 'tools'), [root]);
  assert.deepEqual([folder.name, folder.folder], ['tools (2)', true]);
  fs.writeFileSync(at('.idea', 'libraries', 'tools__2_.xml'), '<component name="libraryTable">\n  <library name="tools (2)">\n    <CLASSES />\n  </library>\n</component>\n');
  assert.equal(libraryPlace(at('drop', 'tools'), [root]).name, 'tools (3)');
  // Outside an IntelliJ IDEA project, or in a module with a build file, there is nothing to add to.
  const bare = project(t, { 'kits/util.jar': 'jar', 'shop.iml': moduleText('', plainEntries) });
  assert.equal(libraryPlace(path.join(bare, 'kits', 'util.jar'), [bare]), null);
  const built = project(t, { ...files(), 'pom.xml': '<project />\n', 'web/pom.xml': '<project />\n' });
  assert.equal(libraryPlace(path.join(built, 'kits', 'util.jar'), [built]), null);
});

test('a project library goes to .idea/libraries and the chosen module names it after its last entry', t => {
  const root = project(t, files()), at = (...parts) => path.join(root, ...parts);
  const written = addLibrary(libraryPlace(at('kits', 'util.jar'), [root]), { name: 'util', level: 'project', module: 'shop' });
  assert.equal(written, at('.idea', 'libraries', 'util.xml'));
  assert.equal(fs.readFileSync(written, 'utf8'), ['<component name="libraryTable">', '  <library name="util">', '    <CLASSES>', '      <root url="jar://$PROJECT_DIR$/kits/util.jar!/" />',
    '    </CLASSES>', '    <JAVADOC />', '    <SOURCES />', '  </library>', '</component>', ''].join('\n'));
  assert.equal(fs.readFileSync(at('shop.iml'), 'utf8'), moduleText('', [...plainEntries, '    <orderEntry type="library" name="tools" level="project" />',
    '    <orderEntry type="library" name="util" level="project" />']));
  assert.ok(imlLibraryJars([root]).jars.includes(at('kits', 'util.jar')));
  // The same name again is refused; the file name of another library keeps its own.
  assert.throws(() => addLibrary(libraryPlace(at('kits', 'util.jar'), [root]), { name: 'util', level: 'project', module: 'web' }), /already in the project/u);
  const second = addLibrary(libraryPlace(at('drop', 'tools'), [root]), { name: 'tools (2)', level: 'project', module: 'web' });
  assert.equal(path.basename(second), 'tools__2_.xml');
  assert.match(fs.readFileSync(second, 'utf8'), /<root url="file:\/\/\$PROJECT_DIR\$\/drop\/tools" \/>\n {4}<\/CLASSES>\n {4}<JAVADOC \/>\n {4}<SOURCES \/>\n {4}<jarDirectory url="file:\/\/\$PROJECT_DIR\$\/drop\/tools" recursive="false" \/>/u);
  assert.match(fs.readFileSync(at('web', 'web.iml'), 'utf8'), /<orderEntry type="sourceFolder" forTests="false" \/>\n {4}<orderEntry type="library" name="tools \(2\)" level="project" \/>\n {2}<\/component>/u);
  assert.ok(imlLibraryJars([root]).jars.includes(at('drop', 'tools', 'x.jar')));
});

test('a module library stays in the module file, and a module file with CRLF lines keeps them', t => {
  const root = project(t, { ...files(), 'web/web.iml': moduleText('', plainEntries, '\r\n') }), at = (...parts) => path.join(root, ...parts);
  addLibrary(libraryPlace(at('web', 'own', 'web-kit.jar'), [root]), { name: ' kit ', level: 'module', module: 'web' });
  assert.equal(fs.readFileSync(at('web', 'web.iml'), 'utf8'), moduleText('', [...plainEntries, '    <orderEntry type="module-library">', '      <library name="kit">',
    '        <CLASSES>', '          <root url="jar://$MODULE_DIR$/own/web-kit.jar!/" />', '        </CLASSES>', '        <JAVADOC />', '        <SOURCES />', '      </library>',
    '    </orderEntry>'], '\r\n'));
  assert.ok(imlLibraryJars([root]).jars.includes(at('web', 'own', 'web-kit.jar')));
  assert.throws(() => addLibrary(libraryPlace(at('web', 'own', 'web-kit.jar'), [root]), { name: 'kit', level: 'module', module: 'web' }), /already in web/u);
  // A JAR outside the module folder is named from the project folder.
  addLibrary(libraryPlace(at('kits', 'util.jar'), [root]), { name: 'util', level: 'module', module: 'web' });
  assert.match(fs.readFileSync(at('web', 'web.iml'), 'utf8'), /<root url="jar:\/\/\$PROJECT_DIR\$\/kits\/util\.jar!\/" \/>/u);
  assert.equal(fs.existsSync(at('.idea', 'libraries', 'util.xml')), false);
  assert.throws(() => addLibrary(libraryPlace(at('kits', 'util.jar'), [root]), { name: 'other', level: 'global', module: 'web' }), /no global libraries/u);
  assert.throws(() => addLibrary(libraryPlace(at('kits', 'util.jar'), [root]), { name: '  ', level: 'project', module: 'web' }), /Enter a library name/u);
  assert.throws(() => addLibrary(libraryPlace(at('kits', 'util.jar'), [root]), { name: 'other', level: 'project', module: 'gone' }), /Choose a module/u);
});
