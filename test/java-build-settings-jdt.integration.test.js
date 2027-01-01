'use strict';

// The settings of the pages Compiler, Annotation Processors and Excludes with the real Java engine and the real entry of the Java features: what a build leaves out, which processors run and where
// their sources go (docs/desktop-05870-build-settings.md). It needs the engine of an installed build, whose extension folder ROCKETBRAIN_ENGINE_EXTENSION names. The processor is compiled here with the
// JDK of the engine. Maven works offline.

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: wait } = require('node:timers/promises');
const { readBundledEngine } = require('../src/java/bundled-engine');
const { SETTINGS } = require('../src/java/build-settings-vscode');
const { openWindow } = require('./helpers/engine-real');

const extension = process.env.ROCKETBRAIN_ENGINE_EXTENSION, repository = process.env.ROCKETBRAIN_MAVEN_TEST_REPOSITORY, options = { skip: !extension && 'needs an installed Java engine', timeout: 500_000 };
async function until(check, time = 120_000) { for (const end = Date.now() + time; ;) { const value = await check(); if (value) return value; if (Date.now() > end) throw Error('It did not happen: ' + check); await wait(50); } }

// It writes for each marked class another one with a word, which is an option of the processor.
const PROCESSOR = `package marks;

import java.io.Writer;
import java.util.Set;
import javax.annotation.processing.*;
import javax.lang.model.SourceVersion;
import javax.lang.model.element.*;

@SupportedAnnotationTypes("marks.Mark")
@SupportedOptions("mark.word")
public class MarkProcessor extends AbstractProcessor {
    @Override public SourceVersion getSupportedSourceVersion() { return SourceVersion.latest(); }
    @Override public boolean process(Set<? extends TypeElement> types, RoundEnvironment round) {
        for (Element element : round.getElementsAnnotatedWith(Mark.class)) {
            String name = element.getSimpleName() + "Mark", word = processingEnv.getOptions().getOrDefault("mark.word", "none");
            try (Writer out = processingEnv.getFiler().createSourceFile("shop." + name, element).openWriter()) {
                out.write("package shop;\\n\\npublic class " + name + " {\\n    public static final String WORD = \\"" + word + "\\";\\n}\\n");
            } catch (java.io.IOException error) { throw new RuntimeException(error); }
        }
        return true;
    }
}
`;
/** A JAR file with the processor and its annotation. */
function marksJar(t) {
  const folder = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-marks-'))), bin = path.join(readBundledEngine(path.resolve(extension)).javaHome, 'bin'), at = (...names) => path.join(folder, ...names); t.after(() => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 }));
  fs.mkdirSync(at('src')); fs.mkdirSync(at('out', 'META-INF', 'services'), { recursive: true }); fs.writeFileSync(at('src', 'MarkProcessor.java'), PROCESSOR); fs.writeFileSync(at('src', 'Mark.java'), 'package marks;\n\npublic @interface Mark {\n}\n'); fs.writeFileSync(at('out', 'META-INF', 'services', 'javax.annotation.processing.Processor'), 'marks.MarkProcessor\n');
  const tool = (name, ...args) => execFileSync(path.join(bin, process.platform === 'win32' ? name + '.exe' : name), args, { windowsHide: true }); tool('javac', '--release', '21', '-proc:none', '-d', at('out'), at('src', 'Mark.java'), at('src', 'MarkProcessor.java')); tool('jar', '--create', '--file', at('marks.jar'), '-C', at('out'), '.');
  return at('marks.jar');
}
const shelf = name => `package shop;\n\n@marks.Mark\npublic class ${name} {\n    String word = ${name}Mark.WORD;\n}\n`, plain = (name, inside = '') => `package shop;\n\npublic class ${name} {\n${inside}}\n`;
const wordIn = file => { try { return /WORD = "([^"]*)"/u.exec(fs.readFileSync(file, 'utf8'))?.[1]; } catch { return undefined; } };
const namesIn = folder => { try { return fs.readdirSync(folder, { recursive: true }).map(name => name.split(path.sep).join('/')).filter(name => fs.statSync(path.join(folder, name)).isFile()).sort(); } catch { return []; } };

/** A window on a folder of sources. The engine makes its project for the first Java file that is there. */
async function sourcesWindow(t, files, first) {
  const jar = marksJar(t), stands = { 'source-root-start': require('../src/java/source-root-start'), 'iml-libraries': require('../src/java/iml-libraries') }, window = await openWindow(t, { extension, files, stands }), { java, root, editor } = window; fs.mkdirSync(path.join(root, 'lib')); fs.copyFileSync(jar, path.join(root, 'lib', 'marks.jar'));
  editor.vscode.workspace.findFiles = async pattern => JSON.stringify(pattern?.values ?? pattern).includes('.java') ? [editor.vscode.Uri.file(path.join(root, first))] : [];
  const page = request => editor.commands[SETTINGS](request), change = async work => { const { token, state } = await page({ action: 'read' }); work(state); await page({ action: 'apply', token, state }); };
  await java.start(); editor.open(path.join(root, first), fs.readFileSync(path.join(root, first), 'utf8')); await until(() => java.workbench.getSnapshot().projects.length > 0);
  const store = () => { const data = java.getState().workspaceData, name = fs.readdirSync(data).find(one => one.startsWith('shop_')); return path.join(data, name); }, classes = () => namesIn(path.join(store(), 'bin')).map(name => name.replace(/^shop\//u, ''));
  const told = [], build = async () => { const answer = await java.buildWorkspace(undefined, { onUncompiled: text => told.push(text) }); return answer; };
  return { ...window, at: (...names) => path.join(root, ...names), page, change, store, classes, build, told };
}
const IML = '<?xml version="1.0" encoding="UTF-8"?>\n<module type="JAVA_MODULE" version="4">\n  <component name="NewModuleRootManager" inherit-compiler-output="true">\n    <exclude-output />\n    <content url="file://$MODULE_DIR$">\n      <sourceFolder url="file://$MODULE_DIR$/src" isTestSource="false" />\n      <sourceFolder url="file://$MODULE_DIR$/test" isTestSource="true" />\n    </content>\n    <orderEntry type="inheritedJdk" />\n    <orderEntry type="sourceFolder" forTests="false" />\n    <orderEntry type="module-library">\n      <library>\n        <CLASSES>\n          <root url="jar://$MODULE_DIR$/lib/marks.jar!/" />\n        </CLASSES>\n        <JAVADOC />\n        <SOURCES />\n      </library>\n    </orderEntry>\n  </component>\n</module>\n';
const MODULES = '<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n  <component name="ProjectModuleManager">\n    <modules>\n      <module fileurl="file://$PROJECT_DIR$/shop.iml" filepath="$PROJECT_DIR$/shop.iml" />\n    </modules>\n  </component>\n</project>\n';

test('a module without a build tool gets its processors, their options and the files that are left out', options, async t => {
  const w = await sourcesWindow(t, { 'shop.iml': IML, '.idea/modules.xml': MODULES, 'src/shop/Shelf.java': shelf('Shelf'), 'src/shop/words.properties': 'a=b\n', 'src/shop/notes.md': 'x\n', 'test/shop/ShelfTest.java': shelf('ShelfTest') }, 'src/shop/Shelf.java'), { change, build, classes, store, at } = w;
  assert.equal(await build(), 2, 'nobody makes ShelfMark'); assert.deepEqual(classes(), ['Shelf.class', 'notes.md', 'words.properties']);

  await change(state => { state.profiles[0].enabled = true; state.profiles[0].options.push({ name: 'mark.word', value: 'pine & oak: 한글' }); }); assert.equal(await build(), 1); assert.deepEqual(classes(), ['Shelf.class', 'ShelfMark.class', 'notes.md', 'words.properties']);
  assert.deepEqual([wordIn(path.join(store(), 'generated', 'shop', 'ShelfMark.java')), wordIn(path.join(store(), 'generated_tests', 'shop', 'ShelfTestMark.java'))], ['pine & oak: 한글', 'pine & oak: 한글']); assert.deepEqual(namesIn(at()).filter(name => /Mark\.java$/u.test(name)), [], 'nothing of it stands in the project');
  assert.ok(w.java.workbench.getSnapshot().projects[0].sourceRoots.every(one => !one.unavailable));
  // Another option asks for other sources.
  await change(state => { state.profiles[0].options[0].value = 'ash'; }); w.told.length = 0; assert.equal(await build(), 1); assert.deepEqual(w.told, ['The compiler options have changed: compiling everything again']); assert.equal(wordIn(path.join(store(), 'generated', 'shop', 'ShelfMark.java')), 'ash'); w.told.length = 0; await build(); assert.deepEqual(w.told, []);

  await change(state => { Object.assign(state.profiles[0], { toRoot: true, main: 'gen', test: 'gen-tests', fromClasspath: false, path: [at('lib', 'marks.jar')], processors: ['marks.MarkProcessor'] }); }); assert.equal(await build(), 1); assert.deepEqual([wordIn(at('gen', 'shop', 'ShelfMark.java')), wordIn(at('gen-tests', 'shop', 'ShelfTestMark.java'))], ['ash', 'ash']);

  // What is left out is not there for others.
  await change(state => { state.excludes.push({ path: at('src', 'shop', 'Shelf.java'), isFolder: false, deep: false }); state.patterns.push('!?*.md'); }); await build(); assert.ok(!classes().includes('Shelf.class')); assert.ok(!classes().includes('notes.md')); assert.ok(classes().includes('words.properties'));
  await change(state => { state.excludes = []; state.profiles[0].enabled = false; }); assert.equal(await build(), 2); assert.deepEqual(classes().filter(name => /class$/u.test(name)), ['Shelf.class']);
});

test('a folder without module files gets them too, and a folder that is left out alone keeps the folders below it', options, async t => {
  const w = await sourcesWindow(t, { 'src/shop/Shelf.java': shelf('Shelf'), 'src/shop/deep/Low.java': 'package shop.deep;\n\npublic class Low {\n}\n' }, 'src/shop/Shelf.java'), { change, build, classes, store, at } = w; await build(); assert.deepEqual(classes(), ['Shelf.class', 'deep/Low.class']);
  await change(state => { state.profiles[0].enabled = true; }); assert.equal(await build(), 1); assert.deepEqual(classes(), ['Shelf.class', 'ShelfMark.class', 'deep/Low.class']); assert.equal(wordIn(path.join(store(), 'generated', 'shop', 'ShelfMark.java')), 'none');
  await change(state => { state.profiles[0].enabled = false; state.excludes.push({ path: at('src', 'shop'), isFolder: true, deep: false }); }); assert.equal(await build(), 1); assert.deepEqual(classes(), ['deep/Low.class']);
  await change(state => { state.excludes[0].deep = true; }); assert.equal(await build(), 1); assert.deepEqual(classes(), []); await change(state => { state.excludes = []; }); assert.equal(await build(), 2); assert.deepEqual(classes(), ['Shelf.class', 'deep/Low.class']);
});

test('a module of Maven leaves files out until they are taken back, and after an import as well', options, async t => {
  const head = '<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion>', level = '<properties><maven.compiler.source>21</maven.compiler.source><maven.compiler.target>21</maven.compiler.target></properties>';
  const window = await openWindow(t, { extension, files: { 'pom.xml': `${head}<groupId>shop</groupId><artifactId>shelves</artifactId><version>1</version>${level}</project>\n`, 'src/main/java/shop/Good.java': plain('Good'), 'src/main/java/shop/Broken.java': plain('Broken', '    int x = "";\n') }, settings: repository ? { 'maven.localRepository': repository } : {} }), { java, root, editor } = window;
  const page = request => editor.commands[SETTINGS](request), classes = () => namesIn(path.join(root, 'target', 'classes', 'shop')); await java.start(); await until(() => java.workbench.getSnapshot().projects.length > 0); assert.equal(await java.buildWorkspace(undefined, {}), 2);
  const uri = editor.vscode.Uri.file(path.join(root, 'src', 'main', 'java', 'shop', 'Broken.java')).toString(); assert.equal(await page({ action: 'exclude', from: 'compile', uri }), true); assert.equal(await page({ action: 'exclude', from: 'compile', uri }), false); assert.match(fs.readFileSync(path.join(root, '.idea', 'compiler.xml'), 'utf8'), /<file url="file:\/\/\$PROJECT_DIR\$\/src\/main\/java\/shop\/Broken\.java" \/>/u);
  assert.equal(await java.buildWorkspace(undefined, {}), 1); assert.deepEqual(classes(), ['Good.class']); assert.deepEqual((await page({ action: 'read' })).modules, [{ name: 'shelves', tool: 'maven' }]);
  // The engine makes the class path of a module anew when its POM is another one.
  fs.writeFileSync(path.join(root, 'pom.xml'), `${head}<groupId>shop</groupId><artifactId>shelves</artifactId><version>2</version>${level}</project>\n`); await java.workbench.reloadProjects?.(); await java.workbench.refresh(); assert.equal(await java.buildWorkspace(undefined, {}), 1); assert.deepEqual(classes(), ['Good.class']);
  const { token, state } = await page({ action: 'read' }); state.excludes = []; await page({ action: 'apply', token, state }); assert.equal(await java.buildWorkspace(undefined, {}), 2);
});

test('the engine builds by itself after a change as long as the project wants it', options, async t => {
  const w = await sourcesWindow(t, { 'src/shop/Shelf.java': plain('Shelf') }, 'src/shop/Shelf.java'), { java, editor, change, build, classes, at } = w; await build(); assert.deepEqual(classes(), ['Shelf.class']);
  await wait(4000); // The engine does not build by itself in its first moments.
  const add = name => { fs.writeFileSync(at('src', 'shop', `${name}.java`), plain(name)); editor.seen('Create', at('src', 'shop', `${name}.java`)); }; add('One'); await until(() => classes().includes('One.class'));
  await change(state => { state.auto = false; }); await wait(1000); add('Two'); await wait(5000); assert.ok(!classes().includes('Two.class')); assert.equal(await build(), 1); assert.ok(classes().includes('Two.class')); await change(state => { state.auto = true; }); await wait(1000); add('Three'); await until(() => classes().includes('Three.class')); assert.ok(java.getState());
});
