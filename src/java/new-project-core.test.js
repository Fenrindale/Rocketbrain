'use strict';

// The files of a new project (src/java/new-project-core.js, src/java/project-layouts.js): what each kind and build system gets, that
// nothing already there is changed, and that a failed or cancelled write takes back only what it made.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createNewProject, normalizeNewProject, gitInit, wrapperFiles, writeLayout, fitVersions } = require('./new-project-core');
const { layoutOf } = require('./project-layouts');

async function sandbox(t, release = '20.0.2') {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-new-project-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const jdkHome = path.join(root, 'jdk'), suffix = process.platform === 'win32' ? '.exe' : '';
  await fs.mkdir(path.join(jdkHome, 'bin'), { recursive: true });
  for (const name of ['java', 'javac']) await fs.writeFile(path.join(jdkHome, 'bin', name + suffix), 'stand-in');
  await fs.writeFile(path.join(jdkHome, 'release'), `JAVA_VERSION="${release}"\n`);
  return { root, jdkHome, parent: path.join(root, 'projects') };
}
const ask = (parent, jdkHome, more = {}) => ({ kind: 'java', name: 'shop', parent, buildSystem: 'maven', jdkHome, sdk: '20', groupId: 'org.example', artifactId: '', addSampleCode: true, createGitRepository: false, ...more });
const files = async folder => (await fs.readdir(folder, { recursive: true, withFileTypes: true })).filter(item => item.isFile()).map(item => path.relative(folder, path.join(item.parentPath ?? item.path, item.name)).split(path.sep).join('/')).sort();
const read = (folder, file) => fs.readFile(path.join(folder, ...file.split('/')), 'utf8');

test('a Java project with Maven has a POM for its JDK, the sample class in the group package and the folders', async t => {
  const { parent, jdkHome } = await sandbox(t), made = await createNewProject(ask(parent, jdkHome));
  assert.equal(made.status, 'created'); assert.equal(made.location, path.join(parent, 'shop')); assert.equal(made.model, 'maven'); assert.equal(made.javaVersion, 20);
  assert.deepEqual(await files(made.location), ['.gitignore', 'pom.xml', 'src/main/java/org/example/Main.java']);
  for (const folder of ['src/main/resources', 'src/test/java']) assert.ok((await fs.stat(path.join(made.location, ...folder.split('/')))).isDirectory(), folder);
  const pom = await read(made.location, 'pom.xml');
  assert.match(pom, /<groupId>org\.example<\/groupId>\s*<artifactId>shop<\/artifactId>/u);
  assert.match(pom, /<maven\.compiler\.release>20<\/maven\.compiler\.release>|<release>20<\/release>/u);
  assert.match(await read(made.location, 'src/main/java/org/example/Main.java'), /^package org\.example;/u);
});

test('Gradle gets build and settings files in its DSL and the wrapper of the app, Kotlin and Groovy their own folders', async t => {
  const { root, parent, jdkHome } = await sandbox(t, '21.0.1'), wrapper = path.join(root, 'wrapper');
  await fs.mkdir(wrapper);
  for (const name of ['gradlew', 'gradlew.bat', 'gradle-wrapper.jar']) await fs.writeFile(path.join(wrapper, name), `stand-in ${name}`);
  const kotlin = await createNewProject(ask(parent, jdkHome, { buildSystem: 'gradle', gradleDsl: 'kotlin' }), { wrapper });
  assert.deepEqual(await files(kotlin.location), ['.gitignore', 'build.gradle.kts', 'gradle/wrapper/gradle-wrapper.jar', 'gradle/wrapper/gradle-wrapper.properties', 'gradlew', 'gradlew.bat', 'settings.gradle.kts', 'src/main/java/org/example/Main.java']);
  assert.match(await read(kotlin.location, 'gradle/wrapper/gradle-wrapper.properties'), /gradle-9\.9\.4-bin\.zip/u);
  assert.match(await read(kotlin.location, 'settings.gradle.kts'), /rootProject\.name = "shop"/u);
  assert.equal(await read(kotlin.location, 'gradlew.bat'), 'stand-in gradlew.bat');
  const groovy = await createNewProject(ask(parent, jdkHome, { name: 'tales', kind: 'groovy', buildSystem: 'gradle', gradleDsl: 'groovy', gradleVersion: '8.14.9' }));
  assert.ok((await files(groovy.location)).includes('src/main/groovy/org/example/Main.groovy'));
  assert.match(await read(groovy.location, 'gradle/wrapper/gradle-wrapper.properties'), /gradle-8\.14\.9-bin\.zip/u);
  assert.equal((await files(groovy.location)).includes('gradlew'), false, 'without the app a project has no wrapper scripts');
  const notes = await createNewProject(ask(parent, jdkHome, { name: 'notes', kind: 'kotlin', buildSystem: 'maven' }));
  assert.ok((await files(notes.location)).includes('src/main/kotlin/Main.kt'));
});

test('an IntelliJ project has its .iml, the .idea files and Main in src; an empty project only .gitignore', async t => {
  const { parent, jdkHome } = await sandbox(t), made = await createNewProject(ask(parent, jdkHome, { buildSystem: 'intellij', moduleName: 'core' }));
  assert.equal(made.model, 'sources');
  assert.deepEqual(await files(made.location), ['.gitignore', '.idea/.gitignore', '.idea/misc.xml', '.idea/modules.xml', 'core.iml', 'src/Main.java']);
  assert.match(await read(made.location, '.idea/misc.xml'), /project-jdk-name="20"/u);
  assert.match(await read(made.location, '.idea/modules.xml'), /\$PROJECT_DIR\$\/core\.iml/u);
  const bare = await createNewProject(ask(parent, jdkHome, { name: 'bare', buildSystem: 'intellij', addSampleCode: false }));
  assert.deepEqual((await files(bare.location)).filter(file => file.startsWith('src')), []);
  const empty = await createNewProject({ kind: 'empty', name: 'empty', parent });
  assert.deepEqual(await files(empty.location), ['.gitignore']);
});

test('a folder that has files keeps them: what is there is answered, the rest is written', async t => {
  const { parent, jdkHome } = await sandbox(t), place = path.join(parent, 'shop');
  await fs.mkdir(place, { recursive: true }); await fs.writeFile(path.join(place, 'pom.xml'), 'mine'); await fs.writeFile(path.join(place, 'notes.txt'), 'kept');
  const made = await createNewProject(ask(parent, jdkHome));
  assert.deepEqual(made.kept, ['pom.xml']);
  assert.equal(await read(place, 'pom.xml'), 'mine'); assert.equal(await read(place, 'notes.txt'), 'kept');
  assert.ok((await files(place)).includes('src/main/java/org/example/Main.java'));
});

test('wrong names, places and JDKs are refused before anything is written', async t => {
  const { root, parent, jdkHome } = await sandbox(t);
  const refused = async (more, pattern) => { const made = await createNewProject(ask(parent, jdkHome, more)); assert.equal(made.status, 'failed'); assert.match(made.message, pattern); };
  await refused({ name: 'a?b' }, /name of a folder/u);
  await refused({ name: 'CON' }, /name of a folder/u);
  await refused({ parent: 'relative/place' }, /full path/u);
  await refused({ jdkHome: path.join(root, 'nothing') }, /not a supported JDK/u);
  await refused({ groupId: 'org.class-1' }, /can't be a group/u);
  await refused({ artifactId: 'a b' }, /Latin letters/u);
  await refused({ buildSystem: 'ant' }, /build system/u);
  await assert.rejects(fs.stat(parent), { code: 'ENOENT' });
  assert.throws(() => normalizeNewProject({ kind: 'cobol', name: 'x', parent, jdkHome }), /kind of project/u);
});

test('versions that don\'t run on the chosen JDK are left out', () => {
  assert.deepEqual(fitVersions({ javaVersion: 11, groovyVersion: '6.0.1', gradleVersion: '9.9.4' }), { javaVersion: 11 });
  assert.deepEqual(fitVersions({ javaVersion: 21, groovyVersion: '6.0.1', gradleVersion: '9.9.4' }), { javaVersion: 21, groovyVersion: '6.0.1', gradleVersion: '9.9.4' });
  assert.match(layoutOf({ kind: 'language', language: 'java', buildSystem: 'gradle', gradleDsl: 'kotlin', name: 'a', groupId: 'org.example', artifactId: 'a', javaVersion: 11, addSampleCode: false })
    .files.find(([file]) => file.endsWith('gradle-wrapper.properties'))[1], /gradle-8\.14\.9-bin\.zip/u);
});

test('a write that fails or is cancelled takes back only the files and folders it made', async t => {
  const { root } = await sandbox(t), target = path.join(root, 'made', 'here'), layout = { directories: ['src'], files: [['a.txt', 'a'], ['b/c.txt', 'c']] };
  const failing = { ...require('node:fs/promises'), writeFile: async (file, text, options) => { if (file.endsWith('c.txt')) throw Object.assign(Error('full'), { code: 'ENOSPC' }); return fs.writeFile(file, text, options); } };
  await assert.rejects(writeLayout(target, layout, { io: failing }), { code: 'ENOSPC' });
  await assert.rejects(fs.stat(path.join(root, 'made')), { code: 'ENOENT' });
  const controller = new AbortController(); controller.abort();
  await assert.rejects(writeLayout(target, layout, { signal: controller.signal }), { code: 'cancelled' });
  await assert.rejects(fs.stat(path.join(root, 'made')), { code: 'ENOENT' });
  assert.deepEqual(wrapperFiles(undefined), []);
  assert.deepEqual(wrapperFiles(path.join(root, 'w')).map(([file]) => file), ['gradlew', 'gradlew.bat', 'gradle/wrapper/gradle-wrapper.jar']);
});

test('Git that is missing or fails leaves the project made, with the reason', async t => {
  const { parent, jdkHome } = await sandbox(t), events = {};
  const spawn = () => { const child = { kill() {}, once(name, run) { events[name] = run; if (name === 'close') setTimeout(() => run(128)); return child; } }; return child; };
  const made = await createNewProject(ask(parent, jdkHome, { createGitRepository: true }), { spawn });
  assert.equal(made.status, 'created'); assert.match(made.problem, /Git couldn't make a repository/u);
  const asked = []; await gitInit('D:\\p\\shop', { spawnImpl: (git, args, options) => { asked.push([git, args, options.shell]); return { kill() {}, once(name, run) { if (name === 'close') setTimeout(() => run(0)); } }; } });
  assert.deepEqual(asked, [['git', ['init', '-q', '--', 'D:\\p\\shop'], false]]);
});
