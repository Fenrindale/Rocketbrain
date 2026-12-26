'use strict';

// An annotation processor that needs the compiler of the JDK and one that never ends, with the real Java engine and the real entry of the Java
// features. It needs the engine of an installed build, whose extension folder ROCKETBRAIN_ENGINE_EXTENSION names. The processors are compiled
// here with the JDK of the engine, and the project names their jar by its path, so nothing is downloaded. ROCKETBRAIN_MAVEN_TEST_REPOSITORY is
// the local repository with the plugins of Maven, if it isn't to be the one of the user.

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: wait } = require('node:timers/promises');
const { readBundledEngine } = require('../src/java/bundled-engine');
const { openWindow } = require('./helpers/engine-real');

const extension = process.env.ROCKETBRAIN_ENGINE_EXTENSION, repository = process.env.ROCKETBRAIN_MAVEN_TEST_REPOSITORY, options = { skip: !extension && 'needs an installed Java engine', timeout: 500_000 };
async function until(check, time = 180_000) { for (const end = Date.now() + time; ;) { const value = check(); if (value) return value; if (Date.now() > end) throw Error('It did not happen: ' + check); await wait(50); } }

// Trees is asked for at the start, as most of these processors do. What one throws later, in process, the engine passes over.
const processorFor = mark => `package lab;

import java.util.Set;
import javax.annotation.processing.*;
import javax.lang.model.SourceVersion;
import javax.lang.model.element.*;

@SupportedAnnotationTypes("lab.Mark")
public class Marks extends AbstractProcessor {
    @Override public SourceVersion getSupportedSourceVersion() { return SourceVersion.latest(); }${mark === 'javac' ? `
    @Override public void init(ProcessingEnvironment environment) { super.init(environment); com.sun.source.util.Trees.instance(environment); }` : ''}
    @Override public boolean process(Set<? extends TypeElement> types, RoundEnvironment round) {
        for (Element element : round.getElementsAnnotatedWith(Mark.class)) if (element.getAnnotation(Mark.class).value().equals("forever")) for (;;) try { Thread.sleep(1000); } catch (InterruptedException e) { /* It goes on. */ }
        return true;
    }
}
`;
/** A Maven build of two modules. The class Ship of the second has a mark for the processor. */
function project(t, mark) {
  const folder = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-library-'))), bin = path.join(readBundledEngine(path.resolve(extension)).javaHome, 'bin'), at = (...names) => path.join(folder, ...names); t.after(() => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 }));
  fs.mkdirSync(at('src')); fs.mkdirSync(at('out', 'META-INF', 'services'), { recursive: true }); fs.writeFileSync(at('src', 'Marks.java'), processorFor(mark)); fs.writeFileSync(at('src', 'Mark.java'), 'package lab;\n\npublic @interface Mark {\n    String value();\n}\n'); fs.writeFileSync(at('out', 'META-INF', 'services', 'javax.annotation.processing.Processor'), 'lab.Marks\n');
  const tool = (name, ...args) => execFileSync(path.join(bin, process.platform === 'win32' ? name + '.exe' : name), args, { windowsHide: true }); tool('javac', '--release', '21', '-proc:none', '-d', at('out'), at('src', 'Mark.java'), at('src', 'Marks.java')); tool('jar', '--create', '--file', at('marks.jar'), '-C', at('out'), '.');
  const head = '<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion>', pom = (name, more = '') => `${head}<parent><groupId>shop</groupId><artifactId>shop</artifactId><version>1</version></parent><artifactId>${name}</artifactId>${more}</project>\n`;
  const library = `<dependencies><dependency><groupId>lab</groupId><artifactId>marks</artifactId><version>1</version><scope>system</scope><systemPath>${folder.replaceAll('\\', '/')}/marks.jar</systemPath></dependency></dependencies>`;
  return { 'pom.xml': `${head}<groupId>shop</groupId><artifactId>shop</artifactId><version>1</version><packaging>pom</packaging><modules><module>core</module><module>sea</module></modules><properties><maven.compiler.source>21</maven.compiler.source><maven.compiler.target>21</maven.compiler.target></properties></project>\n`,
    'core/pom.xml': pom('core'), 'core/src/main/java/core/Main.java': 'package core;\n\npublic class Main {\n}\n', 'sea/pom.xml': pom('sea', library), 'sea/src/main/java/sea/Ship.java': `package sea;\n\n@lab.Mark("${mark}")\npublic class Ship {\n    int size = 3;\n}\n` };
}
const OFF = 'The annotation processors of sea cannot run in the Java engine and were switched off. Build it with Maven or Gradle to run them.';
const settings = repository ? { 'maven.localRepository': repository } : {};
async function open(t, more) {
  const window = await openWindow(t, { extension, settings, ...more }), shown = []; window.editor.vscode.window.showWarningMessage = async (text, ...buttons) => { shown.push(text); return buttons.find(button => button === 'Restart Java Engine'); };
  const projects = () => window.java.workbench.getSnapshot().projects.length > 1, isThere = (...names) => fs.existsSync(path.join(window.root, ...names)); return { ...window, shown, async ready() { await until(projects); }, classes: () => [isThere('core/target/classes/core/Main.class'), isThere('sea/target/classes/sea/Ship.class')] };
}

test('a processor that needs javac: the first build compiles its module without it, and the next window begins so', options, async t => {
  const first = await open(t, { files: project(t, 'javac') }); await first.java.start(); await first.ready(); assert.equal(await first.java.buildWorkspace(undefined, {}), 1); assert.deepEqual([first.classes(), first.shown], [[true, true], [OFF]]);
  assert.equal(await first.java.executeWorkspaceCommand('vscode.java.buildWorkspace', JSON.stringify({ mainClass: 'core.Main', projectName: 'core', isFullBuild: false })), 1); await first.close();
  const next = await open(t, { again: first }); await next.java.start(); await next.ready(); assert.equal(await next.java.buildWorkspace(undefined, { full: true }), 1); assert.deepEqual([next.classes(), next.shown], [[true, true], []]);
});

test('a processor that never ends: Stop, one question after the next build, and the engine works without it', options, async t => {
  // The word that makes it endless comes when the project is open. With it from the start the engine can hang before the projects are read, or after.
  const window = await open(t, { files: project(t, 'short') }), { java, editor } = window, ship = path.join(window.root, 'sea/src/main/java/sea/Ship.java'); await java.start(); await window.ready(); assert.equal(await java.buildWorkspace(undefined, {}), 1); assert.deepEqual(window.classes(), [true, true]);
  fs.writeFileSync(ship, fs.readFileSync(ship, 'utf8').replace('short', 'forever')); editor.seen('Change', ship); await wait(2000);
  const stop = new editor.vscode.CancellationTokenSource(), waits = java.buildWorkspace(stop.token, {}); waits.catch(() => {}); await wait(3000); assert.deepEqual(window.shown, []); stop.cancel(); await assert.rejects(waits);
  await assert.rejects(java.buildWorkspace(undefined, {})); assert.deepEqual(window.shown, ['The Java engine stopped responding. A build in it does not end.']); await until(() => window.engines.length === 2); assert.notEqual(window.engines[0].exitCode ?? window.engines[0].signalCode, null, 'the engine that hangs is gone before the next one starts');
  await window.ready(); assert.equal(await java.buildWorkspace(undefined, {}), 1); assert.deepEqual(window.shown.slice(1), ['A build in the Java engine did not end, so the annotation processors of sea were switched off in it. Build it with Maven or Gradle to run them.']); assert.deepEqual(window.classes(), [true, true]);
});

test('a window that is closed while a build in the engine does not end: the next one shows the projects and asks', options, async t => {
  const first = await open(t, { files: project(t, 'short') }), ship = path.join(first.root, 'sea/src/main/java/sea/Ship.java'); await first.java.start(); await first.ready(); assert.equal(await first.java.buildWorkspace(undefined, {}), 1);
  fs.writeFileSync(ship, fs.readFileSync(ship, 'utf8').replace('short', 'forever')); first.editor.seen('Change', ship); await wait(2000); first.java.buildWorkspace(undefined, {}).catch(() => {}); await until(() => first.values.get('rocketbrain.java.unfinishedBuild.v1')); await first.close({ isKilled: true }); assert.deepEqual(first.shown, []);
  const next = await open(t, { again: first }); await next.java.start(); await next.ready(); assert.deepEqual(next.shown, []); await until(() => next.shown.length === 2); assert.equal(next.shown[0], 'The Java engine stopped responding. A build in it does not end.');
  await next.ready(); assert.equal(await next.java.buildWorkspace(undefined, {}), 1); assert.deepEqual(next.classes(), [true, true]); await until(() => !next.values.get('rocketbrain.java.unfinishedBuild.v1'));
});
