'use strict';

// Where the sources and the classes of annotation processors stand (docs/desktop-04970-processors.md). The Java engine keeps those of a Gradle
// project apart from the rest: the sources in bin/generated-sources/annotations and their classes in bin/default.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { describeSourceLayout, isGeneratedFolder } = require('../src/java/workbench-source-layout');
const { classCandidates } = require('../src/java/bytecode-viewer-core');
const { compiledOutputs } = require('../src/java/dependency-workspace');
const { proveClasspathPaths } = require('../src/java/package-classpath');
const { compilerClasspath } = require('../src/java/java-package-rename');
const { moveScope } = require('../src/java/move-scope');

function folder(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'rb-generated-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const at = name => path.join(root, ...name.split('/')), write = (name, data) => { fs.mkdirSync(path.dirname(at(name)), { recursive: true }); fs.writeFileSync(at(name), data); return at(name); };
  return { root, at, write, compiled: name => write(name, Buffer.from('cafebabe00000041', 'hex')) };
}

test('the sources that the engine generates for a Gradle project are generated ones of the main part', t => {
  const { root, at } = folder(t), names = ['src/main/java', 'bin/generated-sources/annotations', 'src/test/java', 'bin/generated-sources-of-mine', 'target/generated-sources/annotations', 'build/generated/sources/annotationProcessor/java/main', 'bin/generated-test-sources/annotations'];
  for (const name of names) fs.mkdirSync(at(name), { recursive: true });
  const project = { root, name: 'shop', tool: 'gradle', libraries: [], sourceRoots: names.map(name => ({ id: name, path: at(name), packages: [] })) };
  // The engine marks the folder with nothing but that it may be missing.
  describeSourceLayout(project, [{ kind: 3, path: at(names[0]), output: at('bin/main'), attributes: {} }, { kind: 3, path: at(names[1]), attributes: { optional: 'true' } }, { kind: 3, path: at(names[2]), output: at('bin/test'), attributes: { test: 'true' } }], at('bin/default'));
  assert.deepEqual(project.sourceRoots.map(({ id, scope, generated }) => [id, scope, generated]), [[names[0], 'main', false], [names[1], 'main', true], [names[2], 'test', false], [names[3], 'unspecified', false], [names[4], 'unspecified', true], [names[5], 'unspecified', true], [names[6], 'test', true]]);
  assert.equal(project.sourceRoots[1].outputPath, at('bin/default'));
  assert.deepEqual([names[1], names[4], names[6], names[0], 'elsewhere'].map(name => isGeneratedFolder(root, at(name))), [true, true, true, false, false]);
});

test('Show Bytecode finds the class of a generated source where Maven, Gradle and the engine put it', t => {
  const { root, at, write, compiled } = folder(t), text = 'package shop; public class BoatMapperImpl {}\n';
  for (const [source, output, label] of [
    ['target/generated-sources/annotations', 'target/classes', 'Maven target/classes'], ['target/generated-test-sources/test-annotations', 'target/test-classes', 'Maven target/test-classes'],
    ['app/bin/generated-sources/annotations', 'app/bin/default', 'Eclipse bin/default'], ['app/bin/generated-test-sources/annotations', 'app/bin/test', 'Eclipse bin/test'], ['lib/build/generated/sources/annotationProcessor/java/main', 'lib/build/classes/java/main', 'Gradle build/classes/java/main']]) {
    const file = write(`${source}/shop/BoatMapperImpl.java`, text), made = compiled(`${output}/shop/BoatMapperImpl.class`);
    assert.deepEqual(classCandidates(file, text, root).map(item => [item.file, item.label, item.internalName]), [[made, label, 'shop/BoatMapperImpl']], source);
  }
  // Another source set keeps to its own folder, and a folder of no known kind is refused as before.
  const own = write('app/src/main/java/shop/Boat.java', 'package shop; class Boat {}'); compiled('app/bin/main/shop/Boat.class'); compiled('app/bin/test/shop/Boat.class');
  assert.deepEqual(classCandidates(own, fs.readFileSync(own, 'utf8'), root).map(item => item.label), ['Eclipse bin/main']);
  assert.throws(() => classCandidates(write('app/bin/other/shop/BoatMapperImpl.java', text), text, root), /standard Maven or Gradle/u); assert.ok(at('app'));
});

test('compiled dependencies are read from the classes of generated sources too, once', async t => {
  const { root, at, compiled } = folder(t), project = (name, paths = []) => ({ id: name, root: at(name), imported: { libraries: paths.map(item => ({ kind: 'classpath', path: at(`${name}/${item}`) })) } });
  compiled('app/bin/main/shop/Boat.class'); compiled('app/bin/default/shop/BoatMapperImpl.class'); compiled('app/bin/test/shop/BoatTest.class');
  const seen = async (...projects) => (await compiledOutputs(projects)).map(item => [path.relative(root, item.directory).split(path.sep).join('/'), item.sourceSet]).sort();
  const all = [['app/bin/default', 'main'], ['app/bin/main', 'main'], ['app/bin/test', 'test']];
  assert.deepEqual(await seen(project('app')), all); assert.deepEqual(await seen(project('app', ['bin/default', 'bin/main'])), all);
  // Gradle itself compiles both into one folder.
  for (const name of ['Boat', 'BoatMapperImpl']) compiled(`lib/build/classes/java/main/shop/${name}.class`);
  compiled('lib/bin/default/shop/BoatMapperImpl.class'); assert.deepEqual(await seen(project('lib')), [['lib/build/classes/java/main', 'main']]);
});

test('Move and Rename know the folder of generated classes as one of the project itself', async t => {
  const { root, at, write } = folder(t), uri = file => ({ scheme: 'file', fsPath: file, toString: () => pathToFileURL(file).href });
  fs.mkdirSync(at('bin/default'), { recursive: true }); fs.mkdirSync(at('bin/main'), { recursive: true });
  assert.deepEqual(compilerClasspath({ root, classpaths: { classpaths: [at('bin/main'), at('bin/default')] } }), []);
  assert.throws(() => compilerClasspath({ root, classpaths: { classpaths: [at('bin/other')] } }), /known project outputs/u);
  write('bin/default/META-INF/services/shop.Boat', 'shop.Barge\n');
  const planned = new Map([['META-INF/services/shop.Boat', { sha256: require('node:crypto').createHash('sha256').update('shop.Barge\n').digest('hex') }]]);
  assert.equal((await proveClasspathPaths([at('bin/default')], root, [], planned)).proof.directories, 1);
  const source = write('src/main/java/shop/Boat.java', 'package shop; class Boat {}'); write('src/main/java/module-info.java', 'module shop {}');
  const vscode = { Uri: { file: uri, parse: value => uri(fileURLToPath(value)) }, workspace: { getWorkspaceFolder: () => ({ uri: uri(root) }) } };
  const ask = paths => async (_method, { command }) => command === 'java.project.getAll' ? [uri(root).toString()] : command === 'java.project.getSettings' ? { 'org.eclipse.jdt.ls.core.sourcePaths': [at('src/main/java')] } : { projectRoot: uri(root).toString(), classpaths: paths, modulepaths: [] };
  const scope = paths => moveScope(vscode, ask(paths), uri(source), uri(source), undefined, { allowPackageModule: true });
  assert.deepEqual((await scope([at('bin/main'), at('bin/default')])).source.classpaths.classpaths, [at('bin/main'), at('bin/default')]);
  await assert.rejects(scope([at('src')]), /owned main output/u);
});
