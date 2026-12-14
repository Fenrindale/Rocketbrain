'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { triggerFiles, testFolders, addTestFolders } = require('../src/java/source-root-start');
const { describeSourceLayout } = require('../src/java/workbench-source-layout');
const { buildArtifact, readArtifactStore, saveArtifact } = require('../src/java/project-artifacts');
const { testOutput, sourceFile } = require('../src/java/engine-output');
const { jdtLaunchArguments } = require('../src/java/runtime');

const SOURCES = 'org.eclipse.jdt.ls.core.sourcePaths';
function folder(t, files) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-source-root-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  return root;
}
const uri = file => ({ scheme: 'file', fsPath: file, toString: () => pathToFileURL(file).href });
// A class file with nothing but its name, its parent and the source file it came from.
function classFile(source) {
  const u2 = value => Buffer.from([value >> 8, value & 255]);
  const utf8 = text => Buffer.concat([Buffer.from([1]), u2(Buffer.byteLength(text)), Buffer.from(text)]);
  return Buffer.concat([Buffer.from('cafebabe00000041', 'hex'), u2(8),
    utf8('demo/Some'), Buffer.from([7]), u2(1), utf8('java/lang/Object'), Buffer.from([7]), u2(3), Buffer.from([3, 0, 0, 0, 9]), utf8('SourceFile'), utf8(source),
    u2(33), u2(2), u2(4), u2(0), u2(0), u2(0), u2(1), u2(6), Buffer.from([0, 0, 0, 2]), u2(7)]);
}

test('The engine is told one Java file per folder: an open one, else one of the main sources', async () => {
  const asked = [], root = path.resolve('/work/app'), other = path.resolve('/work/plain');
  const vscode = { RelativePattern: class { constructor(base, pattern) { Object.assign(this, { base, pattern }); } },
    workspace: { workspaceFolders: [{ uri: uri(root) }, { uri: uri(other) }, { uri: { scheme: 'vscode-vfs', fsPath: '/x' } }],
      textDocuments: [{ languageId: 'java', uri: uri(path.join(other, 'Main.java')) }, { languageId: 'java', uri: uri(path.resolve('/elsewhere/A.java')) }],
      async findFiles(pattern, skipped, limit) {
        asked.push(pattern.pattern); assert.match(skipped, /node_modules/); assert.equal(limit, 1);
        return pattern.pattern === 'src/**/*.java' ? [uri(path.join(root, 'src/app/App.java'))] : [];
      } } };
  assert.deepEqual(await triggerFiles(vscode), [uri(path.join(root, 'src/app/App.java')).toString(), uri(path.join(other, 'Main.java')).toString()]);
  assert.deepEqual(asked, ['src/main/java/**/*.java', 'src/**/*.java']);
  assert.deepEqual(await triggerFiles({ workspace: {} }), [], 'a host without a file search starts as before');
});

test('src/test/java joins src/main/java once, and only without a build file', async t => {
  const files = { 'src/main/java/demo/App.java': '', 'src/test/java/demo/AppTest.java': '' };
  const root = folder(t, files), maven = folder(t, { ...files, 'pom.xml': '' }), bare = folder(t, { 'src/main/java/A.java': '', 'src/test/java/readme.txt': '' });
  assert.deepEqual(testFolders([root, maven, bare]).map(item => item.root), [root]);
  const memory = {}, calls = [], state = { get: key => memory[key], update: async (key, value) => { memory[key] = value; } };
  let sources = [path.join(root, 'src', 'main', 'java', 'demo')];
  const request = async (command, args) => {
    calls.push(command);
    if (command === 'java.project.getSettings') return { [SOURCES]: sources };
    sources = [...sources, path.join(root, 'src', 'test', 'java')];
    assert.deepEqual(args, [pathToFileURL(path.join(root, 'src', 'test', 'java')).href]);
    return { status: true };
  };
  await addTestFolders([root], state, request);
  assert.deepEqual(calls, ['java.project.getSettings'], 'a project laid out another way is left alone');
  sources = [path.join(root, 'src', 'main', 'java')];
  await addTestFolders([root], state, request);
  assert.equal(calls.at(-1), 'java.project.addToSourcePath');
  calls.length = 0; sources = sources.slice(0, 1);
  await addTestFolders([root], state, request);
  assert.deepEqual(calls, [], 'a folder the user unmarked stays unmarked');
});

test("The engine's own output folder is no library, but a project folder is", t => {
  const root = folder(t, { 'src/A.java': '' }), own = path.join(os.tmpdir(), 'engine-data', 'app_1', 'bin'), jar = path.join(os.tmpdir(), 'lib.jar');
  const project = tool => ({ root, tool, name: 'app', sourceRoots: [{ id: 's', path: path.join(root, 'src') }], libraries: [{ path: own }, { path: jar }] });
  const plain = project('java');
  describeSourceLayout(plain, [], own);
  assert.equal(plain.engineOutput, own);
  assert.deepEqual(plain.libraries, [{ path: jar }]);
  const inside = project('java');
  describeSourceLayout(inside, [], path.join(root, 'bin'));
  assert.equal(inside.engineOutput, undefined);
  assert.equal(inside.libraries.length, 2);
  const maven = project('maven');
  describeSourceLayout(maven, [], own);
  assert.equal(maven.engineOutput, undefined);
});

test('The source name of a class file tells which part of one output folder the tests made', t => {
  const root = folder(t, { 'src/main/java/demo/App.java': '', 'src/main/java/demo/a.properties': '', 'src/test/java/demo/AppTest.java': '', 'src/test/java/demo/t.txt': '',
    'bin/demo/App.class': classFile('App.java'), 'bin/demo/AppTest.class': classFile('AppTest.java'), 'bin/demo/Helper.class': classFile('AppTest.java'),
    'bin/demo/Odd.class': 'no class file', 'bin/demo/a.properties': '', 'bin/demo/t.txt': '' });
  assert.equal(sourceFile(classFile('App.java')), 'App.java');
  assert.equal(sourceFile(Buffer.from('text')), undefined);
  const roots = [{ path: path.join(root, 'src/main/java'), scope: 'main' }, { path: path.join(root, 'src/test/java'), scope: 'test' }];
  assert.deepEqual([...testOutput(path.join(root, 'bin'), roots)].sort(), ['demo/AppTest.class', 'demo/Helper.class', 'demo/t.txt']);
  assert.equal(testOutput(path.join(root, 'bin'), roots.slice(0, 1)).size, 0);
});

test("A JAR is made from the engine's output, without the tests unless they are asked for", async t => {
  const engine = folder(t, { 'bin/demo/App.class': classFile('App.java'), 'bin/demo/AppTest.class': classFile('AppTest.java') });
  const root = folder(t, { 'src/main/java/demo/App.java': '', 'src/test/java/demo/AppTest.java': '' });
  const jdk = folder(t, { ['bin/' + (process.platform === 'win32' ? 'jar.exe' : 'jar')]: '' });
  const project = { uri: pathToFileURL(root).href, root, name: 'app', jdk, outputRoots: [], libraries: [], engineOutput: path.join(engine, 'bin'),
    sourceRoots: [{ path: path.join(root, 'src/main/java'), scope: 'main' }, { path: path.join(root, 'src/test/java'), scope: 'test' }] };
  const packed = [];
  const runJar = async (_jar, args, cwd) => {
    const directory = args[args.indexOf('-C') + 1], names = [];
    for (const entry of fs.readdirSync(directory, { recursive: true, withFileTypes: true })) if (entry.isFile()) names.push(entry.name);
    packed.push(names.sort()); fs.writeFileSync(path.resolve(cwd, args[args.indexOf('--file') + 1]), 'jar');
  };
  for (const includeTests of [false, true]) {
    const { artifact } = saveArtifact(project, [root], { projectUri: project.uri, modelRevision: 'm', artifactRevision: readArtifactStore(project, [root]).revision,
      artifact: { name: 'app' + includeTests, moduleUri: project.uri, mainClass: 'demo.App', libraryMode: 'extract', includeTests } }, 'm');
    const built = await buildArtifact(project, [root], artifact, { runJar });
    assert.equal(built.status, 'built');
    assert.deepEqual(fs.readdirSync(path.dirname(built.file)).sort(), ['.rocketbrain-artifact-owner.json', path.basename(built.file)].sort());
  }
  assert.deepEqual(packed, [['App.class'], ['App.class', 'AppTest.class']]);
  fs.rmSync(path.join(engine, 'bin'), { recursive: true });
  await assert.rejects(buildArtifact(project, [root], readArtifactStore(project, [root]).artifacts[0], { runJar }), /Build the module first/);
});

test('The engine keeps its project files out of the project', () => {
  assert.ok(jdtLaunchArguments({ launcher: 'l', configuration: 'c', data: 'd' }).includes('-Djava.import.generatesMetadataFilesAtProjectRoot=false'));
});

test('A class file from a real compiler names its source', { skip: !process.env.ROCKETBRAIN_TEST_JDK }, t => {
  const root = folder(t, { 'demo/Big.java': 'package demo; public class Big<T> { long n = 5000000000L; double d = 1.5; Runnable r = () -> System.out.println(n + " " + d); static class In {} } class Beside {}' });
  execFileSync(path.join(process.env.ROCKETBRAIN_TEST_JDK, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac'), ['-d', 'out', 'demo/Big.java'], { cwd: root });
  for (const name of ['Big', 'Big$In', 'Beside']) assert.equal(sourceFile(fs.readFileSync(path.join(root, 'out', 'demo', name + '.class'))), 'Big.java');
});
