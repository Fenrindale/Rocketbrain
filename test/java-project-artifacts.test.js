'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const crypto = require('node:crypto');
const { readArtifactStore, saveArtifact, removeArtifact, buildArtifact, cleanArtifact } = require('../src/java/project-artifacts');

function fixture(t, jdk) {
  const workspace = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-jar-artifact-')));
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  const root = path.join(workspace, 'module'), output = path.join(root, 'bin');
  fs.mkdirSync(output, { recursive: true });
  const project = { uri: pathToFileURL(root).href, root, name: 'module', jdk,
    outputRoots: [{ path: output, scopes: ['main'] }], libraries: [] };
  const artifact = { name: 'application', moduleUri: project.uri, mainClass: 'demo.Main',
    libraryMode: 'copy', includeTests: false, manifestDirectory: root,
    outputDirectory: path.join(root, 'out', 'artifacts', 'application') };
  const save = values => saveArtifact(project, [workspace], { projectUri: project.uri,
    modelRevision: 'observed', artifactRevision: readArtifactStore(project, [workspace]).revision,
    artifact: { ...artifact, ...values } }, 'observed').artifact;
  return { workspace, root, output, project, artifact, save };
}

test('JAR wizard Cancel leaves no project metadata or output; Apply saves a portable definition', t => {
  const f = fixture(t, 'C:\\jdk');
  assert.equal(fs.existsSync(path.join(f.root, '.rocketbrain')), false);
  assert.equal(readArtifactStore(f.project, [f.workspace]).artifacts.length, 0);
  assert.equal(fs.existsSync(path.join(f.root, '.rocketbrain')), false, 'opening and abandoning a draft is read only');
  const saved = f.save({ mainClass: '' });
  assert.equal(saved.name, 'application');
  assert.equal(readArtifactStore(f.project, [f.workspace]).artifacts[0].id, saved.id);
  assert.equal(fs.existsSync(f.artifact.outputDirectory), false, 'Apply saves the definition but does not build');
  assert.equal(fs.existsSync(path.join(f.root, '.idea')), false);
});

test('JAR artifact refuses stale definition and overlapping output paths before writing', t => {
  const f = fixture(t, 'C:\\jdk');
  assert.throws(() => saveArtifact(f.project, [f.workspace], { projectUri: f.project.uri,
    modelRevision: 'observed', artifactRevision: 'stale', artifact: f.artifact }, 'observed'), /changed/);
  assert.throws(() => f.save({ outputDirectory: f.output }), /outside compiled output/);
  assert.equal(fs.existsSync(path.join(f.root, '.rocketbrain')), false);
});

test('Clean removes only the output the artifact made, and is fine without one', t => {
  const f = fixture(t, 'C:\\jdk'), saved = f.save(), out = saved.outputDirectory, jar = path.join(out, 'application.jar');
  assert.deepEqual(cleanArtifact(f.project, [f.workspace], saved), { status: 'cleaned' });
  fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(jar, 'jar');
  assert.throws(() => cleanArtifact(f.project, [f.workspace], saved), /not owned/);
  const sha256 = crypto.createHash('sha256').update('jar').digest('hex');
  fs.writeFileSync(path.join(out, '.rocketbrain-artifact-owner.json'), JSON.stringify({ id: saved.id, moduleUri: f.project.uri,
    files: [{ path: 'application.jar', size: 3, sha256 }] }));
  fs.writeFileSync(path.join(out, 'keep.txt'), 'mine');
  assert.throws(() => cleanArtifact(f.project, [f.workspace], saved), /not owned/);
  assert.equal(fs.readFileSync(path.join(out, 'keep.txt'), 'utf8'), 'mine');
  fs.unlinkSync(path.join(out, 'keep.txt'));
  assert.deepEqual(cleanArtifact(f.project, [f.workspace], saved), { status: 'cleaned' });
  assert.equal(fs.existsSync(out), false);
  assert.equal(readArtifactStore(f.project, [f.workspace]).artifacts.length, 1, 'the definition stays');
});

test('JDK jar builds a manifest, compiled main class and copied library, or one JAR with the library and the tests inside',
  { skip: !process.env.ROCKETBRAIN_TEST_JDK }, async t => {
    const jdk = process.env.ROCKETBRAIN_TEST_JDK;
    const exe = name => path.join(jdk, 'bin', name + (process.platform === 'win32' ? '.exe' : ''));
    const f = fixture(t, jdk);
    const source = path.join(f.root, 'src', 'demo', 'Main.java');
    fs.mkdirSync(path.dirname(source), { recursive: true });
    fs.writeFileSync(source, 'package demo; public class Main { public static void main(String[] args) { System.out.print("ok"); } }');
    execFileSync(exe('javac'), ['-d', f.output, source], { windowsHide: true });
    const libDir = path.join(f.root, 'library-contents'), lib = path.join(f.root, 'sample.jar');
    fs.mkdirSync(libDir); fs.writeFileSync(path.join(libDir, 'library.txt'), 'payload');
    execFileSync(exe('jar'), ['--create', '--file', lib, '-C', libDir, '.'], { windowsHide: true });
    f.project.libraries = [{ name: 'sample.jar', path: lib, kind: 'classpath' }];
    const saved = f.save();
    const built = await buildArtifact(f.project, [f.workspace], saved);
    assert.equal(built.status, 'built');
    assert.ok(fs.statSync(built.file).size > 100);
    assert.ok(fs.existsSync(path.join(saved.outputDirectory, 'lib', 'sample.jar')));
    const entries = execFileSync(exe('jar'), ['--list', '--file', built.file], { encoding: 'utf8', windowsHide: true });
    assert.match(entries, /demo\/Main\.class/);
    const extracted = path.join(f.workspace, 'unpacked'); fs.mkdirSync(extracted);
    execFileSync(exe('jar'), ['--extract', '--file', built.file, 'META-INF/MANIFEST.MF'], { cwd: extracted, windowsHide: true });
    const manifest = fs.readFileSync(path.join(extracted, 'META-INF', 'MANIFEST.MF'), 'utf8');
    assert.match(manifest, /Main-Class: demo\.Main/);
    assert.match(manifest, /Class-Path: lib\/sample\.jar/);
    const original = fs.readFileSync(built.file);
    await assert.rejects(() => buildArtifact(f.project, [f.workspace], saved,
      { runJar: async () => { throw Error('jar failed'); } }), /jar failed/);
    assert.deepEqual(fs.readFileSync(built.file), original, 'a failed rebuild preserves the previous JAR');
    const personal = path.join(saved.outputDirectory, 'keep.txt'); fs.writeFileSync(personal, 'user file');
    await assert.rejects(() => buildArtifact(f.project, [f.workspace], saved), /not owned/);
    assert.equal(fs.readFileSync(personal, 'utf8'), 'user file');
    assert.deepEqual(fs.readFileSync(built.file), original, 'a user-added output remains untouched');
    fs.unlinkSync(personal);
    fs.appendFileSync(built.file, 'user change');
    const modified = fs.readFileSync(built.file);
    await assert.rejects(() => buildArtifact(f.project, [f.workspace], saved), /modified file/);
    assert.deepEqual(fs.readFileSync(built.file), modified, 'a modified owned-name JAR remains untouched');
    fs.writeFileSync(built.file, original);
    const copiedLibrary = path.join(saved.outputDirectory, 'lib', 'sample.jar');
    fs.appendFileSync(copiedLibrary, 'user change');
    await assert.rejects(() => buildArtifact(f.project, [f.workspace], saved), /modified file/);
    assert.match(fs.readFileSync(copiedLibrary, 'utf8'), /user change$/);
    fs.copyFileSync(lib, copiedLibrary);
    assert.equal((await buildArtifact(f.project, [f.workspace], saved)).status, 'built',
      'an entirely owned artifact output may be rebuilt');
    // Extracted libraries: one JAR, without the library's signatures, and the module's own file where both have one.
    fs.mkdirSync(path.join(libDir, 'META-INF')); fs.writeFileSync(path.join(libDir, 'META-INF', 'OLD.SF'), 'signed');
    fs.writeFileSync(path.join(libDir, 'shared.txt'), 'library'); fs.writeFileSync(path.join(f.output, 'shared.txt'), 'module');
    execFileSync(exe('jar'), ['--create', '--file', lib, '-C', libDir, '.'], { windowsHide: true });
    const listed = file => execFileSync(exe('jar'), ['--list', '--file', file], { encoding: 'utf8', windowsHide: true }).split(/\r?\n/).filter(name => name && !name.endsWith('/')).sort();
    const extract = f.save({ name: 'module:jar', jarName: 'module.jar', libraryMode: 'extract', outputDirectory: '' });
    assert.equal(extract.outputDirectory, path.join(f.root, 'out', 'artifacts', 'module_jar'));
    const single = await buildArtifact(f.project, [f.workspace], extract);
    assert.equal(single.file, path.join(extract.outputDirectory, 'module.jar'));
    assert.deepEqual(fs.readdirSync(extract.outputDirectory).sort(), ['.rocketbrain-artifact-owner.json', 'module.jar']);
    assert.deepEqual(listed(single.file), ['META-INF/MANIFEST.MF', 'demo/Main.class', 'library.txt', 'shared.txt']);
    execFileSync(exe('jar'), ['--extract', '--file', single.file, 'shared.txt'], { cwd: extracted, windowsHide: true });
    assert.equal(fs.readFileSync(path.join(extracted, 'shared.txt'), 'utf8'), 'module');
    assert.equal(execFileSync(exe('java'), ['-jar', single.file], { encoding: 'utf8', windowsHide: true }), 'ok');
    assert.equal((await buildArtifact(f.project, [f.workspace], extract)).status, 'built');

    // Include tests adds the test output; the module's dependencies and <All Modules> add the other modules.
    const tests = path.join(f.root, 'test-bin'), other = path.join(f.workspace, 'other'), third = path.join(f.workspace, 'third');
    for (const [folder, name] of [[tests, 'test.txt'], [path.join(other, 'bin'), 'other.txt'], [path.join(third, 'bin'), 'third.txt']]) {
      fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, name), name);
    }
    f.project.id = 'one'; f.project.outputRoots.push({ path: tests, scopes: ['test'] });
    f.project.libraries = [{ name: 'other', path: path.join(other, 'bin'), kind: 'classpath', projectDependency: { id: 'two' } }];
    const module = (id, root) => ({ id, uri: pathToFileURL(root).href, root, name: path.basename(root), libraries: [], outputRoots: [{ path: path.join(root, 'bin'), scopes: ['main'] }] });
    const projects = [f.project, module('two', other), module('three', third)], options = { projects, jarHome: jdk };
    const all = async (name, values) => listed((await buildArtifact(f.project, [f.workspace], f.save({ name, libraryMode: 'extract', outputDirectory: '', ...values }), options)).file)
      .filter(entry => /^\w+\.txt$/.test(entry));
    assert.deepEqual(await all('plain'), ['other.txt', 'shared.txt']);
    assert.deepEqual(await all('tested', { includeTests: true }), ['other.txt', 'shared.txt', 'test.txt']);
    assert.deepEqual(await all('everything', { allModules: true }), ['other.txt', 'shared.txt', 'third.txt']);
    const before = readArtifactStore(f.project, [f.workspace]).artifacts.length;
    assert.equal(removeArtifact(f.project, [f.workspace], extract.id).artifacts.length, before - 1);
    assert.equal(removeArtifact(f.project, [f.workspace], extract.id).artifacts.length, before - 1, 'removing it twice changes nothing');
  });

test('JAR build refuses an output-parent junction before creating any external directory',
  { skip: !process.env.ROCKETBRAIN_TEST_JDK }, async t => {
    const f = fixture(t, process.env.ROCKETBRAIN_TEST_JDK);
    const external = path.join(f.workspace, 'outside'); fs.mkdirSync(external);
    const link = path.join(f.root, 'linked');
    try { fs.symlinkSync(external, link, process.platform === 'win32' ? 'junction' : 'dir'); }
    catch (error) { t.skip('This host does not allow test directory links: ' + error.code); return; }
    const destination = path.join(link, 'nested', 'artifact');
    const saved = f.save({ mainClass: '', outputDirectory: destination });
    await assert.rejects(() => buildArtifact(f.project, [f.workspace], saved), /contains a link/);
    assert.equal(fs.existsSync(path.join(external, 'nested')), false);
  });
