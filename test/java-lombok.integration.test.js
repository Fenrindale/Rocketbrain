'use strict';

// Lombok with the real Java engine and the real entry of the Java features: seen before the start or only on the class path, once more in the
// next window, and an agent that ends the engine. It needs the engine of an installed build, whose extension folder ROCKETBRAIN_ENGINE_EXTENSION
// names, and a jar of Lombok, ROCKETBRAIN_LOMBOK_TEST_JAR. Nothing is downloaded: the project names the jar by its path.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: wait } = require('node:timers/promises');
const { lombokVersion } = require('../src/java/annotation-processing');
const { readBuildMark } = require('../src/java/runtime');
const { FAILED } = require('../src/java/processor-start');
const { openWindow } = require('./helpers/engine-real');
const { lombokJar, sha256, temporary } = require('./helpers/lombok-fixture');

const extension = process.env.ROCKETBRAIN_ENGINE_EXTENSION, jar = process.env.ROCKETBRAIN_LOMBOK_TEST_JAR, options = { skip: !(extension && jar) && 'needs an installed Java engine and a jar of Lombok', timeout: 400_000 };
async function until(check, time = 180_000) { for (const end = Date.now() + time; ;) { const value = check(); if (value) return value; if (Date.now() > end) throw Error('It did not happen: ' + check); await wait(50); } }

const MOLE = 'package shop;\n\n@lombok.Getter\n@lombok.Setter\npublic class Mole {\n    private int depth;\n    @lombok.Getter(lazy = true) private final int twice = getDepth() * 2;\n}\n';
const MAIN = 'package shop;\n\npublic class Main {\n    static int look(Mole mole) {\n        mole.setDepth(3);\n        return mole.getDepth() + mole.getTwice();\n    }\n}\n';
/** The word in the pom.xml can be written so that nobody finds it before the engine has read the project. */
function project(t, isHidden) {
  const folder = temporary(t, 'rb-library-'), file = path.join(folder, 'lombok.jar'); fs.copyFileSync(jar, file);
  const word = isHidden ? '&#108;ombok' : 'lombok', bytes = fs.readFileSync(jar);
  return { lombok: { path: file, version: lombokVersion(bytes), sha256: sha256(bytes) }, files: { 'src/main/java/shop/Mole.java': MOLE, 'src/main/java/shop/Main.java': MAIN,
    'pom.xml': `<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion><groupId>shop</groupId><artifactId>shop</artifactId><version>1</version><properties><maven.compiler.source>21</maven.compiler.source><maven.compiler.target>21</maven.compiler.target></properties><dependencies><dependency><groupId>org.project${word}</groupId><artifactId>${word}</artifactId><version>1</version><scope>system</scope><systemPath>${folder.replaceAll('\\', '/')}/${word}.jar</systemPath></dependency></dependencies></project>\n` } };
}
const agents = window => window.launches.map(launch => launch.args.filter(arg => arg.startsWith('-javaagent:')).length);
const isReady = window => () => window.java.getState().state === 'running' && window.java.getState().ready;

test('Lombok that only the class path shows starts the engine once more, and the next window begins with it', options, async t => {
  const { files, lombok } = project(t, true), first = await openWindow(t, { extension, files, lombok });
  await first.java.start(); await until(() => first.launches.length === 2); assert.deepEqual(agents(first), [0, 1]); await until(isReady(first));
  assert.ok(first.editor.lines.includes(`Lombok is used by shop. The Java engine starts again with Lombok ${lombok.version}.`), first.editor.lines.join('\n'));
  assert.equal(await first.java.buildWorkspace(), 1, 'the build of everything in the background was waited for'); assert.deepEqual(readBuildMark(first.launches[1].data), { agent: 'unsaved', gradle: true }, 'the engine saves its projects when it ends');
  assert.equal(first.launches[1].data, first.launches[0].data); assert.match(fs.readFileSync(path.join(first.root, 'target/classes/shop/Mole.class'), 'latin1'), /getTwice/u);
  // A rename keeps the annotation of the lazy getter, which the engine writes over, and changes the name in its value instead.
  const uri = first.editor.vscode.Uri.file(path.join(first.root, 'src/main/java/shop/Mole.java')).toString(), ask = method => method('textDocument/rename', { textDocument: { uri }, position: { line: 5, character: 18 }, newName: 'draught' });
  const edit = await ask((...parts) => first.client().sendRequest(...parts)), text = JSON.stringify(edit.documentChanges); assert.match(text, /setDraught/u); assert.deepEqual(edit.lombok, { unsure: [], isComplete: true });
  assert.deepEqual(edit.documentChanges.find(item => item.textDocument.uri.endsWith('/Mole.java')).edits.map(item => [item.range.start.line, item.newText]), [[5, 'draught'], [6, 'getDraught']]); assert.doesNotMatch(text, /@getDraught|lombok/u);
  // An engine that is killed forgets this build. What it saved last are the problems from before it had Lombok.
  await first.close({ isKilled: true });
  for (const isStale of [true, false]) {
    const next = await openWindow(t, { extension, lombok, again: first }); await next.java.start(); await until(isReady(next)); assert.deepEqual(agents(next), [1]);
    assert.deepEqual([next.launches[0].made.isStale, next.launches[0].made.isProven], [isStale, !isStale]); assert.equal(await next.java.buildWorkspace(), 1); await wait(3000); assert.equal(next.launches.length, 1);
    await next.close(); assert.deepEqual(readBuildMark(next.launches[0].data), { agent: lombok.sha256, gradle: true });
  }
});

test('a project that names Lombok starts with it at once, and the setting takes it away', options, async t => {
  const { files, lombok } = project(t, false), window = await openWindow(t, { extension, files, lombok }); await window.java.start(); await until(isReady(window));
  assert.equal(await window.java.buildWorkspace(), 1); assert.deepEqual(agents(window), [1]); assert.deepEqual(window.editor.shown, []);
  window.editor.configure({ 'annotationProcessing.lombok': 'off' }); await until(() => window.launches.length === 2); await until(isReady(window));
  assert.equal(await window.java.buildWorkspace(), 2, 'nobody makes the getters now'); assert.deepEqual(agents(window), [1, 0]);
});

test('an agent that ends the engine at its start is left out, and Java works', options, async t => {
  const { files } = project(t, false), bytes = lombokJar('1.18.90', 'no class'), broken = path.join(temporary(t), 'lombok.jar'); fs.writeFileSync(broken, bytes);
  const window = await openWindow(t, { extension, files, lombok: { path: broken, version: '1.18.90', sha256: sha256(bytes) } }); await window.java.start(); await until(isReady(window));
  assert.deepEqual(agents(window), [1, 0]); assert.deepEqual(window.editor.shown.map(item => item.text), [FAILED]); assert.equal(await window.java.buildWorkspace(), 2);
});
