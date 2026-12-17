'use strict';

// The files of a new module (src/java/new-module-core.js): its folder, and its place in the project: <modules> of a Maven parent, the
// settings file of a Gradle build, or .idea/modules.xml. The one file outside the module is changed last and only if nobody changed it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createNewModule, readPom, withGradleModule, withMavenModule } = require('../src/java/new-module-core');

const pom = (more = '') => `<?xml version="1.0" encoding="UTF-8"?>\n<project xmlns="http://maven.apache.org/POM/4.0.0">\n  <modelVersion>4.0.0</modelVersion>\n  <groupId>org.shop</groupId>\n  <artifactId>shop</artifactId>\n  <version>1.0</version>\n${more}</project>\n`;

async function fixture(t, files = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-new-module-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const jdkHome = path.join(root, 'jdk'), suffix = process.platform === 'win32' ? '.exe' : '', project = path.join(root, 'shop');
  await fs.mkdir(path.join(jdkHome, 'bin'), { recursive: true });
  for (const name of ['java', 'javac']) await fs.writeFile(path.join(jdkHome, 'bin', name + suffix), 'stand-in');
  await fs.writeFile(path.join(jdkHome, 'release'), 'JAVA_VERSION="21.0.4"\n');
  for (const [file, text] of Object.entries(files)) { await fs.mkdir(path.dirname(path.join(project, file)), { recursive: true }); await fs.writeFile(path.join(project, file), text); }
  return { root, jdkHome, project };
}
const ask = (project, jdkHome, more = {}) => ({ root: project, kind: 'java', name: 'core', parent: project, buildSystem: 'maven', jdkHome, sdk: '21', groupId: 'org.shop', artifactId: 'core', addSampleCode: true, ...more });
const files = async folder => (await fs.readdir(folder, { recursive: true, withFileTypes: true })).filter(item => item.isFile()).map(item => path.relative(folder, path.join(item.parentPath ?? item.path, item.name)).split(path.sep).join('/')).sort();
const read = (...parts) => fs.readFile(path.join(...parts), 'utf8');

test('a Maven module is named in <modules> of its parent, which becomes a pom, and names the parent back', async t => {
  const { project, jdkHome } = await fixture(t, { 'pom.xml': pom() });
  const made = await createNewModule(ask(project, jdkHome, { under: project }));
  assert.equal(made.status, 'created'); assert.equal(made.location, path.join(project, 'core')); assert.equal(made.build, path.join(project, 'core', 'pom.xml')); assert.equal(made.under, project);
  assert.deepEqual(await files(made.location), ['pom.xml', 'src/main/java/org/shop/Main.java']);
  const parent = await read(project, 'pom.xml');
  assert.match(parent, /<artifactId>shop<\/artifactId>\n  <packaging>pom<\/packaging>/u);
  assert.match(parent, /  <modules>\n    <module>core<\/module>\n  <\/modules>\n<\/project>/u);
  const child = await read(made.location, 'pom.xml');
  assert.match(child, /<parent>\s*<groupId>org\.shop<\/groupId>\s*<artifactId>shop<\/artifactId>\s*<version>1\.0<\/version>\s*(?:<relativePath>\.\.\/pom\.xml<\/relativePath>\s*)?<\/parent>/u);
});

test('the POM keeps its line ends, its other modules and a module that is named already', () => {
  const text = pom('  <packaging>pom</packaging>\n  <modules>\n    <module>api</module>\n  </modules>\n').replace(/\n/gu, '\r\n');
  const once = withMavenModule(text, 'core').text;
  assert.ok(once.includes('    <module>api</module>\r\n    <module>core</module>\r\n  </modules>'));
  assert.ok(!/[^\r]\n/u.test(once));
  assert.equal(withMavenModule(once, 'core').text, once);
  assert.match(withMavenModule(pom('  <packaging/>\n  <modules/>\n'), 'core').text, /<packaging>pom<\/packaging>\n  <modules>\n    <module>core<\/module>\n  <\/modules>/u);
  assert.deepEqual(readPom(pom().replace('<groupId>org.shop</groupId>', '<parent><groupId>org.top</groupId><artifactId>top</artifactId><version>2</version></parent>')).groupId, 'org.top');
  assert.throws(() => withMavenModule('<!DOCTYPE project [<!ENTITY a "b">]><project/>', 'core'), { code: 'unsupported-parent' });
  assert.throws(() => withMavenModule('<project><artifactId>a</artifactId></project>', 'core'), /names no group, artifact or version/u);
});

test('a Gradle module gets an include line in the settings file of the build, in its DSL', async t => {
  assert.equal(withGradleModule('rootProject.name = "shop"\n', 'kotlin', 'core', 'core').text, 'rootProject.name = "shop"\ninclude(":core")\n');
  assert.equal(withGradleModule("rootProject.name = 'shop'", 'groovy', 'libs/core', 'core').text, "rootProject.name = 'shop'\ninclude ':libs:core'\n");
  assert.equal(withGradleModule('', 'kotlin', '../other/core', 'core').text, 'include(":core")\nproject(":core").projectDir = file("../other/core")\n');
  const { project, jdkHome } = await fixture(t, { 'settings.gradle': "rootProject.name = 'shop'\n", 'build.gradle': '' });
  const made = await createNewModule(ask(project, jdkHome, { under: project, buildSystem: 'gradle', gradleDsl: 'groovy' }), { wrapper: path.join(project, 'no-wrapper') });
  assert.equal(made.status, 'created');
  assert.equal(await read(project, 'settings.gradle'), "rootProject.name = 'shop'\ninclude ':core'\n");
  assert.deepEqual(await files(made.location), ['build.gradle', 'src/main/java/org/shop/Main.java'], 'a project of a build has no settings or wrapper of its own');
});

test('an IntelliJ module has its .iml and a line in .idea/modules.xml; the .iml can lie apart from its folder', async t => {
  const { project, jdkHome } = await fixture(t, { 'shop.iml': '<module/>', '.idea/modules.xml': '<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n  <component name="ProjectModuleManager">\n    <modules>\n      <module fileurl="file://$PROJECT_DIR$/shop.iml" filepath="$PROJECT_DIR$/shop.iml" />\n    </modules>\n  </component>\n</project>\n' });
  const made = await createNewModule(ask(project, jdkHome, { buildSystem: 'intellij', ownSdk: true }));
  assert.equal(made.model, 'intellij'); assert.equal(made.iml, path.join(project, 'core', 'core.iml'));
  assert.deepEqual(await files(made.location), ['core.iml', 'src/Main.java']);
  assert.match(await read(made.iml), /<content url="file:\/\/\$MODULE_DIR\$">[\s\S]*jdkName="21"/u);
  assert.match(await read(project, '.idea', 'modules.xml'), /shop\.iml" \/>\n      <module fileurl="file:\/\/\$PROJECT_DIR\$\/core\/core\.iml" filepath="\$PROJECT_DIR\$\/core\/core\.iml" \/>\n    <\/modules>/u);
  const apart = await createNewModule(ask(project, jdkHome, { name: 'tools', buildSystem: 'intellij', moduleName: 'tools', moduleFolder: path.join(project, 'modules'), addSampleCode: false }));
  assert.equal(apart.iml, path.join(project, 'modules', 'tools.iml'));
  assert.match(await read(apart.iml), /<content url="file:\/\/[^"]*tools">/u);
  assert.match(await read(apart.iml), /inheritedJdk/u);
  const again = await createNewModule(ask(project, jdkHome, { name: 'tools', buildSystem: 'intellij', moduleName: 'tools', moduleFolder: path.join(project, 'modules') }));
  assert.deepEqual([again.status, again.message], ['failed', 'tools.iml is there already.']);
});

test('a parent that was changed in the meantime is left alone, and the module folder is taken back', async t => {
  const { project, jdkHome } = await fixture(t, { 'pom.xml': pom() });
  const write = async change => { await fs.writeFile(change.file, pom('  <!-- changed -->\n')); throw Object.assign(Error('pom.xml was changed in the meantime.'), { code: 'parent-changed' }); };
  const made = await createNewModule(ask(project, jdkHome, { under: project }), { write });
  assert.deepEqual([made.status, made.code], ['failed', 'parent-changed']);
  await assert.rejects(fs.stat(path.join(project, 'core')), { code: 'ENOENT' });
  assert.match(await read(project, 'pom.xml'), /changed/u);
});

test('wrong requests are refused before anything is written', async t => {
  const { project, jdkHome } = await fixture(t, { 'pom.xml': '<!DOCTYPE project><project/>' });
  const refused = async (more, code, pattern) => { const made = await createNewModule(ask(project, jdkHome, more)); assert.deepEqual([made.status, made.code], ['failed', code]); assert.match(made.message, pattern); };
  await refused({ under: project }, 'unsupported-parent', /entities of its own/u);
  await refused({ name: 'a:b' }, 'invalid-request', /name of a folder/u);
  await refused({ parent: path.dirname(project), name: path.basename(project) }, 'invalid-request', /folder of its own/u);
  await refused({ buildSystem: 'gradle', under: project }, 'unsupported-parent', /no settings file/u);
  assert.deepEqual(await files(project), ['pom.xml']);
  const controller = new AbortController(); controller.abort();
  assert.equal((await createNewModule(ask(project, jdkHome), { signal: controller.signal })).status, 'cancelled');
  assert.deepEqual(await files(project), ['pom.xml']);
});
