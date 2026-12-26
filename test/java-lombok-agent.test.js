'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { dropOldCopies, entryOf, hasLombok, lombokAgent, lombokVersion, namesLombok } = require('../src/java/annotation-processing');
const { readBuildMark, resolveLaunch, writeBuildMark } = require('../src/java/runtime');
const { zipArchive } = require('../src/zip-writer');
const { engineFolders, lombokJar, saved, sha256, temporary, write } = require('./helpers/lombok-fixture');

const real = process.env.ROCKETBRAIN_LOMBOK_TEST_JAR;

/** Lombok as the engine folder has it. */
function carried(root, version = '1.18.90') {
  const bytes = lombokJar(version), file = path.join(root, 'engine', `lombok-${version}.jar`); write(root, { [`engine/lombok-${version}.jar`]: bytes });
  return { path: file, version, sha256: sha256(bytes) };
}

test('a file is read out of a jar, and only a jar of Lombok counts as one', () => {
  const bytes = lombokJar('1.18.90');
  assert.equal(entryOf(bytes, 'LICENSE').toString(), 'The license of the stand-in.\n'); assert.equal(entryOf(bytes, 'NOTICE'), undefined);
  assert.equal(lombokVersion(bytes), '1.18.90');
  assert.equal(lombokVersion(Buffer.concat([bytes.subarray(0, -2), Buffer.from([4, 0]), Buffer.from('note')])), '1.18.90', 'a comment stands behind the list');
  assert.equal(lombokVersion(zipArchive({ 'META-INF/MANIFEST.MF': 'Manifest-Version: 1.0\nPremain-Class: other.Agent\nLombok-Version: 1.18.90\n' })), undefined);
  for (const other of [Buffer.alloc(0), Buffer.from('PK\x05\x06'), Buffer.alloc(5000, 7), bytes.subarray(0, 200), zipArchive({ 'a.txt': 'x' })]) assert.equal(lombokVersion(other), undefined);
  assert.equal(lombokVersion(zipArchive({ 'META-INF/MANIFEST.MF': 'Premain-Class: lombok.launch.Agent\nLombok-Version: ../../x\n' })), 'unknown', 'the version becomes part of a file name');
});

test('the version and the license come out of a real jar of Lombok', { skip: real ? false : 'set ROCKETBRAIN_LOMBOK_TEST_JAR to a jar of Lombok' }, () => {
  const bytes = fs.readFileSync(real);
  assert.match(lombokVersion(bytes), /^\d+\.\d+\.\d+$/u); assert.match(entryOf(bytes, 'LICENSE').toString(), /Permission is hereby granted/u);
});

test('the engine gets a copy of the jar, in the first folder that can hold it', t => {
  const root = temporary(t), bundled = carried(root), places = [path.join(root, 'short'), path.join(root, 'deep', 'folder')];
  const agent = lombokAgent({ bundled, places });
  assert.deepEqual(agent, { file: path.join(places[0], `lombok-agent-1.18.90-${bundled.sha256.slice(0, 8)}.jar`), version: '1.18.90', sha256: bundled.sha256, isOwn: true });
  assert.deepEqual(fs.readFileSync(agent.file), fs.readFileSync(bundled.path)); assert.deepEqual(fs.readdirSync(places[0]), [path.basename(agent.file)], 'nothing half written stays');
  fs.rmSync(places[0], { recursive: true }); fs.writeFileSync(places[0], 'a file in the way');
  assert.equal(path.dirname(lombokAgent({ bundled, places }).file), places[1]);
  assert.throws(() => lombokAgent({ bundled, places: places.slice(0, 1) }), /could not be copied/u);
  assert.equal(lombokAgent({ places }), undefined);
});

test('a damaged copy is written again, and one that is good stays as it is', t => {
  const root = temporary(t), bundled = carried(root), places = [path.join(root, 'short')], { file } = lombokAgent({ bundled, places });
  const old = new Date(Date.now() - 5 * 86400000); fs.utimesSync(file, old, old); const before = fs.statSync(file, { bigint: true }).ino;
  lombokAgent({ bundled, places });
  assert.equal(fs.statSync(file, { bigint: true }).ino, before); assert.ok(fs.statSync(file).mtimeMs > Date.now() - 60000, 'the date says that it is in use');
  fs.writeFileSync(file, 'damaged'); lombokAgent({ bundled, places });
  assert.equal(sha256(fs.readFileSync(file)), bundled.sha256);
  fs.writeFileSync(bundled.path, 'damaged'); assert.throws(() => lombokAgent({ bundled, places }), /Java engine folder is damaged/u);
});

test('copies of other versions go after a day without use, on Windows only', t => {
  const root = temporary(t), day = 86400000, name = version => path.join(root, `lombok-agent-${version}.jar`), names = () => fs.readdirSync(root).sort();
  const old = new Date(Date.now() - 2 * day);
  write(root, { 'lombok-agent-1-aa.jar': 'old', '.lombok-agent-0b.jar': 'half written', 'lombok-agent-2-bb.jar': 'new', 'lombok-agent-3-cc.jar': 'kept', 'settings.json': '{}' });
  for (const file of ['lombok-agent-1-aa.jar', '.lombok-agent-0b.jar', 'lombok-agent-3-cc.jar', 'settings.json']) fs.utimesSync(path.join(root, file), old, old);
  const all = names(); dropOldCopies(name('3-cc'), Date.now(), 'linux'); assert.deepEqual(names(), all);
  dropOldCopies(name('3-cc'), Date.now(), 'win32'); assert.deepEqual(names(), ['lombok-agent-2-bb.jar', 'lombok-agent-3-cc.jar', 'settings.json']);
});

test('a jar that the user names is taken in any version, and anything else is refused with a sentence', t => {
  const root = temporary(t), bundled = carried(root), places = [path.join(root, 'short')], override = path.join(write(root, { 'mine.jar': lombokJar('1.18.95') }), 'mine.jar');
  const agent = lombokAgent({ override, bundled, places }); assert.deepEqual([agent.version, agent.isOwn], ['1.18.95', false]);
  assert.equal(lombokAgent({ override: bundled.path, bundled, places }).isOwn, true);
  write(root, { 'other.jar': zipArchive({ 'a.txt': 'x' }) });
  for (const [file, reason] of [['mine.jar', /absolute path of a JAR/u], [path.join(root, 'short'), /absolute path of a JAR/u], [path.join(root, 'none.jar'), /could not be read/u], [path.join(root, 'other.jar'), /is not a Lombok JAR/u]]) {
    assert.throws(() => lombokAgent({ override: file, bundled, places }), error => reason.test(error.message) && !error.message.includes(root));
  }
});

test('Lombok in a build file and on a class path', () => {
  for (const text of ['<artifactId>lombok</artifactId>', "id 'io.freefair.lombok' version '8.6'", 'implementation("org.projectlombok:lombok:1.18.48") // for the getters', 'url "https://example.invalid/lombok"', "exclude '**/*.x'\nlombok"]) assert.equal(namesLombok(text), true, text);
  for (const text of ['', '<!-- <artifactId>lombok</artifactId> -->', '  // lombok', '/* lombok\n */ java {}', '# lombok = 1', '<a/><!-- lombok']) assert.equal(namesLombok(text), false, text);
  for (const file of ['C:\\m2\\org\\projectlombok\\lombok\\1.18.48\\lombok-1.18.48.jar', '/libs/lombok.jar', 'lombok-1.18.48.jar', '/m2/lombok-1.18.31-SNAPSHOT.jar']) assert.equal(hasLombok(['/a/b.jar', file]), true, file);
  for (const file of ['/libs/lombok-mapstruct-binding-0.2.0.jar', '/libs/lombok-utils.jar', '/lombok/classes', '/libs/mylombok.jar', '/libs/lombok-1.18.48-sources.txt']) assert.equal(hasLombok([file]), false, file);
  assert.equal(hasLombok(undefined), false);
});

test('the engine starts with the agent on the data that it has, and the data says what it was made with', t => {
  const root = temporary(t), bundled = carried(root), folders = engineFolders(root), places = [path.join(root, 'short')], storagePath = path.join(root, 'storage');
  const start = options => resolveLaunch({ ...folders, storagePath, trustedWorkspace: true, ...options }), agentOf = launch => launch.args.filter(arg => arg.startsWith('-javaagent:'));
  const plain = start({}); assert.deepEqual(agentOf(plain), []); assert.deepEqual([plain.annotationProcessing.lombok, plain.made], [null, { agent: 'none', gradle: false, isStale: false, isProven: false }]);
  fs.mkdirSync(path.join(plain.data, '.metadata')); assert.equal(start({ lombok: { bundled, places } }).made.isStale, false, 'an engine that saved nothing begins anew'); saved(plain.data);
  const first = start({ lombok: { bundled, places } });
  assert.equal(first.data, plain.data, 'another folder would cost a whole import'); assert.equal(agentOf(first).length, 1); assert.ok(agentOf(first)[0].includes(places[0]));
  assert.deepEqual(first.annotationProcessing.lombok, { version: '1.18.90', sha256: bundled.sha256 }); assert.deepEqual(first.made, { agent: bundled.sha256, gradle: false, isStale: true, isProven: false });
  assert.equal(start({ lombok: { bundled, places } }).made.isStale, true, 'the build did not happen yet');
  saved(plain.data, -5000); writeBuildMark(first.data, { agent: bundled.sha256, gradle: false }); assert.deepEqual(readBuildMark(first.data), { agent: bundled.sha256, gradle: false }, 'nothing was compiled anew that could be forgotten');
  writeBuildMark(first.data, { agent: bundled.sha256, gradle: false, isRebuilt: true }); assert.deepEqual(readBuildMark(first.data), { agent: 'unsaved', gradle: false }, 'the engine was killed after the build');
  assert.deepEqual(start({ lombok: { bundled, places } }).made, { agent: bundled.sha256, gradle: false, isStale: true, isProven: false });
  saved(first.data, 5000); assert.deepEqual(readBuildMark(first.data), { agent: bundled.sha256, gradle: false });
  assert.deepEqual(start({ lombok: { bundled, places } }).made, { agent: bundled.sha256, gradle: false, isStale: false, isProven: true });
  const newer = path.join(write(root, { 'mine.jar': lombokJar('1.18.95') }), 'mine.jar'); assert.equal(start({ lombok: { override: newer, bundled, places } }).made.isStale, true);
  assert.equal(start({}).made.isStale, true, 'the classes were made with Lombok');
});

test('a Gradle project that is known starts as it was imported, and the switch follows', t => {
  const root = temporary(t), folders = engineFolders(root), start = options => resolveLaunch({ ...folders, storagePath: path.join(root, 'storage'), trustedWorkspace: true, ...options });
  const fresh = start({ gradleAnnotationProcessing: true }); assert.equal(fresh.annotationProcessing.gradle, true); assert.equal(fresh.made.isStale, false);
  saved(fresh.data, 5000);
  const known = start({ gradleAnnotationProcessing: true }); assert.equal(known.annotationProcessing.gradle, false, 'data from before the mark had no processors'); assert.deepEqual([known.made.gradle, known.made.isStale], [true, true]);
  const maven = start({ gradleAnnotationProcessing: true, hasGradle: false }); assert.deepEqual([maven.annotationProcessing.gradle, maven.made.isStale], [true, false]);
  writeBuildMark(fresh.data, { agent: 'none', gradle: true });
  assert.deepEqual([start({ gradleAnnotationProcessing: true }).annotationProcessing.gradle, start({ gradleAnnotationProcessing: true }).made.isStale], [true, false]);
  assert.deepEqual([start({}).annotationProcessing.gradle, start({}).made.isStale], [true, true]);
  fs.writeFileSync(path.join(fresh.data, '.rocketbrain-build'), 'damaged'); assert.equal(start({ gradleAnnotationProcessing: true }).made.isStale, true);
});

test('a jar that cannot be loaded does not keep the engine from starting, and trust comes first', t => {
  const root = temporary(t), folders = engineFolders(root), storagePath = path.join(root, 'storage'), lombok = { override: path.join(root, 'none.jar') };
  const launch = resolveLaunch({ ...folders, storagePath, trustedWorkspace: true, lombok });
  assert.match(launch.annotationProcessing.lombokProblem, /could not be read/u); assert.equal(launch.annotationProcessing.lombok, null); assert.ok(!launch.args.some(arg => arg.startsWith('-javaagent:')));
  for (const options of [{ lombok }, { gradleAnnotationProcessing: true }]) assert.throws(() => resolveLaunch({ ...folders, storagePath, ...options }), /Trust the workspace/u);
});
