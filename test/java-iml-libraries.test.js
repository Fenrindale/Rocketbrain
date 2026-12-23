'use strict';

// The JAR files of the libraries of IntelliJ IDEA module files, for the Java engine (docs/desktop-03950-iml-libraries.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { addressPath, holdsJars, imlLibraryJars, later, libraryPlace, referencedLibraries } = require('../src/java/iml-libraries');

function project(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-iml-libraries-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(root, ...name.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  return root;
}
const moduleText = entries => `<?xml version="1.0" encoding="UTF-8"?>
<module type="JAVA_MODULE" version="4">
  <component name="NewModuleRootManager" inherit-compiler-output="true">
    <exclude-output />
    <content url="file://$MODULE_DIR$">
      <sourceFolder url="file://$MODULE_DIR$/src" isTestSource="false" />
    </content>
    <orderEntry type="inheritedJdk" />
    <orderEntry type="sourceFolder" forTests="false" />
${entries}
  </component>
</module>
`;
const libraryText = (name, classes, sources = [], extra = '') => `<component name="libraryTable">
  <library name="${name}">
    <CLASSES>
${classes.map(url => `      <root url="${url}" />`).join('\n')}
    </CLASSES>
    <JAVADOC />
    <SOURCES>
${sources.map(url => `      <root url="${url}" />`).join('\n')}
    </SOURCES>
${extra}
  </library>
</component>
`;
const modules = names => `<?xml version="1.0" encoding="UTF-8"?>
<project version="4">
  <component name="ProjectModuleManager">
    <modules>
${names.map(name => `      <module fileurl="file://$PROJECT_DIR$/${name}" filepath="$PROJECT_DIR$/${name}" />`).join('\n')}
    </modules>
  </component>
</project>
`;

test('the addresses IntelliJ IDEA writes in module and library files', () => {
  const places = { moduleDir: path.resolve('shop', 'web'), projectDir: path.resolve('shop'), home: path.resolve('home') };
  assert.equal(addressPath('jar://$PROJECT_DIR$/jars/util.jar!/', places), path.resolve('shop', 'jars', 'util.jar'));
  assert.equal(addressPath('file://$MODULE_DIR$/classes', places), path.resolve('shop', 'web', 'classes'));
  assert.equal(addressPath('jar://$MAVEN_REPOSITORY$/org/kit/kit/1.0/kit-1.0.jar!/', places), path.resolve('home', '.m2', 'repository', 'org', 'kit', 'kit', '1.0', 'kit-1.0.jar'));
  assert.equal(addressPath('jar://$USER_HOME$/jars/a.jar!/', places), path.resolve('home', 'jars', 'a.jar'));
  assert.equal(addressPath('jar://C:/jars/a.jar!/', places), path.resolve('C:/jars/a.jar'));
  for (const url of ['jar://$APP_HOME$/a.jar!/', 'jar://jars/a.jar!/', 'http://$PROJECT_DIR$/a.jar', 42]) assert.equal(addressPath(url, places), null, String(url));
});

test('a module gets the JAR files of the project libraries it names, of its own libraries and of JAR folders', t => {
  const root = project(t, {
    '.idea/modules.xml': modules(['shop.iml', 'web/web.iml']),
    '.idea/libraries/util.xml': libraryText('util', ['jar://$PROJECT_DIR$/jars/util.jar!/'], ['jar://$PROJECT_DIR$/jars/util-sources.jar!/']),
    '.idea/libraries/checks.xml': libraryText('checks', ['jar://$PROJECT_DIR$/jars/checks.jar!/', 'jar://$PROJECT_DIR$/jars/gone.jar!/']),
    '.idea/libraries/unused.xml': libraryText('unused', ['jar://$PROJECT_DIR$/jars/unused.jar!/']),
    '.idea/libraries/folder.xml': libraryText('folder', ['file://$PROJECT_DIR$/more'], [], '    <jarDirectory url="file://$PROJECT_DIR$/more" recursive="false" />'),
    'shop.iml': moduleText(['    <orderEntry type="library" name="util" level="project" />', '    <orderEntry type="library" scope="TEST" name="checks" level="project" />',
      '    <orderEntry type="library" name="missing" level="project" />', '    <orderEntry type="library" name="global" level="application" />'].join('\n')),
    'web/web.iml': moduleText(['    <orderEntry type="module-library">', '      <library>', '        <CLASSES>', '          <root url="jar://$MODULE_DIR$/own/web-kit.jar!/" />',
      '        </CLASSES>', '        <JAVADOC />', '        <SOURCES />', '      </library>', '    </orderEntry>', '    <orderEntry type="library" name="folder" level="project" />'].join('\n')),
    'jars/util.jar': 'jar', 'jars/util-sources.jar': 'jar', 'jars/checks.jar': 'jar', 'jars/unused.jar': 'jar', 'web/own/web-kit.jar': 'jar',
    'more/one.jar': 'jar', 'more/two.jar': 'jar', 'more/deeper/three.jar': 'jar', 'more/notes.txt': 'text'
  });
  const found = imlLibraryJars([root]), at = (...parts) => path.join(root, ...parts);
  assert.deepEqual(found.jars.slice().sort(), [at('jars', 'checks.jar'), at('jars', 'util.jar'), at('more', 'one.jar'), at('more', 'two.jar'), at('web', 'own', 'web-kit.jar')].sort());
  assert.deepEqual(found.sources, { [at('jars', 'util.jar')]: at('jars', 'util-sources.jar') });
  const setting = referencedLibraries(found);
  assert.deepEqual([setting.include[0], setting.include.length, setting.exclude, setting.sources], ['lib/**/*.jar', 6, [], found.sources]);
});

test('no setting when the project has no such library, and a module with a build file is left to its build tool', t => {
  const plain = project(t, { '.idea/misc.xml': '<project version="4" />\n', 'plain.iml': moduleText(''), 'lib/a.jar': 'jar' });
  assert.equal(referencedLibraries(imlLibraryJars([plain])), undefined);
  const maven = project(t, { '.idea/libraries/util.xml': libraryText('util', ['jar://$PROJECT_DIR$/jars/util.jar!/']), 'jars/util.jar': 'jar',
    'shop.iml': moduleText('    <orderEntry type="library" name="util" level="project" />'), 'pom.xml': '<project />\n' });
  assert.deepEqual(imlLibraryJars([maven]).jars, []);
  // Without .idea there is no IntelliJ IDEA project to read.
  const bare = project(t, { 'shop.iml': moduleText('    <orderEntry type="library" name="util" level="project" />'), 'jars/util.jar': 'jar' });
  assert.deepEqual(imlLibraryJars([bare]).jars, []);
  // The one module file of the project folder counts when modules.xml is missing.
  const single = project(t, { '.idea/libraries/util.xml': libraryText('util', ['jar://$PROJECT_DIR$/jars/util.jar!/']), 'jars/util.jar': 'jar',
    'shop.iml': moduleText('    <orderEntry type="library" name="util" level="project" />') });
  assert.deepEqual(imlLibraryJars([single]).jars, [path.join(single, 'jars', 'util.jar')]);
});

test('a caller that goes on while the disk is read gets the same answers', async t => {
  const root = project(t, {
    '.idea/modules.xml': modules(['shop.iml', 'web/web.iml', 'gone.iml']),
    '.idea/libraries/util.xml': libraryText('util', ['jar://$PROJECT_DIR$/jars/util.jar!/'], ['jar://$PROJECT_DIR$/jars/util-sources.jar!/']),
    '.idea/libraries/folder.xml': libraryText('folder', ['file://$PROJECT_DIR$/more'], [], '    <jarDirectory url="file://$PROJECT_DIR$/more" recursive="true" />'),
    'shop.iml': moduleText('    <orderEntry type="library" name="util" level="project" />\n    <orderEntry type="library" name="folder" level="project" />'), 'web/web.iml': moduleText(''), 'web/pom.xml': '<project />\n',
    'jars/util.jar': 'jar', 'jars/util-sources.jar': 'jar', 'more/one.jar': 'jar', 'more/deeper/two.jar': 'jar', 'web/own.jar': 'jar', 'empty/notes.txt': 'text'
  });
  const bare = project(t, { 'jars/util.jar': 'jar' }), at = (...parts) => path.join(root, ...parts);
  assert.equal(imlLibraryJars([root, bare]).jars.length, 3);
  assert.deepEqual(await later.imlLibraryJars([root, bare]), imlLibraryJars([root, bare]));
  for (const folder of [at('jars'), at('more'), at('empty'), at('none')]) assert.equal(await later.holdsJars(folder), holdsJars(folder), folder);
  assert.deepEqual([holdsJars(at('jars')), holdsJars(at('empty')), holdsJars(at('none'))], [true, false, false]);
  for (const target of [at('jars', 'util.jar'), at('more'), at('web', 'own.jar'), path.join(bare, 'jars', 'util.jar')]) assert.deepEqual(await later.libraryPlace(target, [root, bare]), libraryPlace(target, [root, bare]), target);
  assert.equal(libraryPlace(at('jars', 'util.jar'), [root]).name, 'util (2)');
  // Nothing of it stands still for a folder.
  const still = t.mock.method(fs, 'readdirSync');
  await later.imlLibraryJars([root]); await later.libraryPlace(at('more'), [root]); await later.holdsJars(at('jars'));
  assert.equal(still.mock.callCount(), 0);
});
