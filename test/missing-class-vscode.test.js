'use strict';

// The quick fixes of a class that the Java engine doesn't know (docs/desktop-05770-build-files.md): what Alt+Enter lists for modules of Maven, Gradle and
// IntelliJ IDEA, and what is written. The files and JARs are real; the engine is the part that is not there.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const test = require('node:test');
const { registerBuildFiles } = require('../src/java/build-files-vscode');
const { coordinatesOf, importedAs, isPublic } = require('../src/java/missing-class');
const { ADD, registerMissingClass } = require('../src/java/missing-class-vscode');
const { applyImlLayout } = require('../src/java/iml-layout');
const { readModule } = require('../src/java/iml-modules');
const { classes, place } = require('./helpers/artifact-repository');
const { buildEditor } = require('./helpers/build-files-editor');
const { iml, library, own, roots, sdk, src } = require('./helpers/module-project');

const CHOOSE = 'rocketbrain.desktop.refactoring.choose', WINDOW = 'rocketbrain.desktop.refactoring.window', TYPE = '16777218';

/** projects: { name: { tool, libraries, tests } }, each in a folder of its name. */
function shop(t, { files, projects, answers = {}, isTrusted = true, fails, jars = () => ({}) }) {
  const f = place(t); for (const [name, text] of Object.entries(files)) f.write(`p/${name}`, text); const paths = jars(f) ?? {}, reloads = [], synced = [];
  const engine = ([name, { tool = 'maven', folder = name, libraries = [], tests = [] }]) => ({ id: name, name, uri: pathToFileURL(f.at('p', folder)).href, root: f.at('p', folder), tool, buildOnly: false, natures: [], libraries: libraries.map(key => ({ path: paths[key] ?? key })), tests: tests.map(key => paths[key]), outputRoots: [], buildFingerprint: 'same',
    sourceRoots: tool === 'java' ? [{ path: f.at('p', folder, 'src'), scope: 'main' }] : [{ path: f.at('p', folder, 'src/main/java'), scope: 'main' }, { path: f.at('p', folder, 'src/test/java'), scope: 'test' }] });
  const snapshot = () => ({ projects: Object.entries(projects).map(engine).map(project => project.tool === 'java' ? applyImlLayout(project, [f.at('p')]) : project) });
  const java = { moduleClasspaths: { async sync() { synced.push('sync'); } }, async requestWorkspaceCommand(_, [uri]) { const project = snapshot().projects.find(item => item.uri === uri); return { classpaths: [...project.libraries.map(item => item.path), ...project.tests], modulepaths: [] }; },
    workbench: { getSnapshot: snapshot, onDidChange: () => ({ dispose() {} }), async refresh() { synced.push('refresh'); }, async resyncProject(options) { if (fails) throw Error(fails); reloads.push([path.basename(options.configurationFile), options.expectedModel, options.allowProjectExecution]); } } };
  const editor = buildEditor(f.at('p'), { isTrusted, answers }), build = registerBuildFiles(editor.vscode, { home: f.at('home'), quiet: 5 }), feature = registerMissingClass(editor.vscode, { java, build }); t.after(() => { feature.dispose(); build.dispose(); });
  /** What Alt+Enter lists for the word that the engine complains about. */
  async function fixes(file, word, { code = TYPE, message = `${word} cannot be resolved to a type`, trigger = 1 } = {}) {
    const document = editor.open(f.at('p', file)), text = document.getText(), at = text.lastIndexOf(word), range = new editor.vscode.Range(document.positionAt(at), document.positionAt(at + word.length));
    const list = await editor.actions[0].provider.provideCodeActions(document, range, { triggerKind: trigger, diagnostics: [{ source: 'Java', severity: 0, code, message, range }] }, {});
    return { document, titles: list.map(item => item.title), run: title => { const { command } = list.find(item => item.title === title); return editor.commands.get(command.command)(...command.arguments); } };
  }
  return { f, ...editor, fixes, reloads, synced, read: name => f.read(`p/${name}`) };
}
const pom = (name, inner = '') => `<project>\r\n    <modelVersion>4.0.0</modelVersion>\r\n    <parent>\r\n        <groupId>org.shop</groupId>\r\n        <artifactId>root</artifactId>\r\n        <version>2.0</version>\r\n    </parent>\r\n    <artifactId>${name}</artifactId>${inner}\r\n</project>\r\n`;
const root = '<project>\n  <groupId>org.shop</groupId><artifactId>root</artifactId><version>2.0</version><packaging>pom</packaging>\n  <modules><module>app</module><module>core</module></modules>\n</project>';
const use = 'package org.app;\n\npublic class Main {\n    Crate crate;\n}\n';

test('names, imports and places of JAR files', () => {
  assert.ok(isPublic('package a;\n@Deprecated public final class Crate<T> {}', 'Crate')); assert.ok(isPublic('public @interface Crate {}', 'Crate')); assert.ok(!isPublic('class Crate {}\npublic class CrateList {}', 'Crate'));
  assert.equal(importedAs('import a.b.Crate;\nimport static a.C.Crate;', 'Crate'), 'a.b.Crate'); assert.equal(importedAs('import a.b.*;', 'Crate'), undefined);
  assert.deepEqual(coordinatesOf('/work/.m2/repository/org/junit/junit/5.1/junit-5.1.jar'), { tool: 'Maven', group: 'org.junit', artifact: 'junit', version: '5.1' }); assert.equal(coordinatesOf('/work/.m2/repository/org/x/y/1/y-1-linux.jar').classifier, 'linux'); assert.deepEqual(coordinatesOf('/g/caches/modules-2/files-2.1/org.x/y/1/ab/y-1.jar'), { tool: 'Gradle', group: 'org.x', artifact: 'y', version: '1' }); assert.equal(coordinatesOf('/lib/y-1.jar'), undefined);
});

test('a class of another Maven module makes that module a dependency, with the import', async t => {
  const { fixes, read, reloads, saved, open, f, told } = shop(t, { projects: { app: {}, core: {} }, files: { 'pom.xml': root, 'app/pom.xml': pom('app'), 'core/pom.xml': pom('core'), 'app/src/main/java/org/app/Main.java': use, 'app/src/test/java/org/app/MainTest.java': use.replace('Main', 'MainTest'), 'core/src/main/java/org/core/Crate.java': 'package org.core;\npublic class Crate {}\n', 'core/src/test/java/org/hidden/Crate.java': 'package org.hidden;\npublic class Crate {}\n' } });
  const list = await fixes('app/src/main/java/org/app/Main.java', 'Crate'); assert.deepEqual(list.titles, ["Add dependency on module 'core'", 'Add Maven dependency…']); assert.equal(await list.run("Add dependency on module 'core'"), true);
  assert.equal(read('app/pom.xml'), pom('app', '\r\n    <dependencies>\r\n        <dependency>\r\n            <groupId>org.shop</groupId>\r\n            <artifactId>core</artifactId>\r\n            <version>2.0</version>\r\n            <scope>compile</scope>\r\n        </dependency>\r\n    </dependencies>')); assert.deepEqual(saved, ['pom.xml']); assert.deepEqual(reloads, [['pom.xml', 'maven', true]]);
  assert.equal(list.document.getText(), use.replace('org.app;\n', 'org.app;\n\nimport org.core.Crate;\n')); assert.equal(open(f.at('p/app/pom.xml')).steps, 1); assert.deepEqual(told, []);
  // A class of the tests gets it for tests alone.
  open(f.at('p/app/pom.xml')).undo(); await open(f.at('p/app/pom.xml')).save(); assert.equal(await (await fixes('app/src/test/java/org/app/MainTest.java', 'Crate')).run("Add dependency on module 'core'"), true); assert.match(read('app/pom.xml'), /<scope>test<\/scope>/u);
});

test('a library of another Maven module is added to the class path, without its version when that is managed', async t => {
  const managed = root.replace('\n</project>', '\n  <dependencyManagement><dependencies><dependency><groupId>org.lib</groupId><artifactId>lib</artifactId><version>1</version></dependency></dependencies></dependencyManagement>\n</project>');
  const { fixes, read } = shop(t, { projects: { app: { libraries: ['known'] }, core: { libraries: ['known', 'lib'], tests: ['testing'] } }, files: { 'pom.xml': managed, 'app/pom.xml': pom('app'), 'core/pom.xml': pom('core'), 'app/src/main/java/org/app/Main.java': use.replace('Crate crate', 'Crate crate; Probe probe; Known known') },
    jars: f => ({ known: f.maven('home/.m2/repository', 'org.known:known:1', classes('org.known.Known')), lib: f.maven('home/.m2/repository', 'org.lib:lib:1', classes('org.lib.Crate')), testing: f.maven('home/.m2/repository', 'org.testing:testing:3', classes('org.testing.Probe')) }) });
  const list = await fixes('app/src/main/java/org/app/Main.java', 'Crate'); assert.deepEqual(list.titles, ["Add 'Maven: org.lib:lib:1' to classpath", 'Add Maven dependency…']); assert.deepEqual((await fixes('app/src/main/java/org/app/Main.java', 'Known')).titles, ['Add Maven dependency…']); assert.deepEqual((await fixes('app/src/main/java/org/app/Main.java', 'Probe')).titles, ["Add 'Maven: org.testing:testing:3' to classpath", 'Add Maven dependency…']);
  assert.equal(await list.run("Add 'Maven: org.lib:lib:1' to classpath"), true); assert.match(read('app/pom.xml'), /<groupId>org\.lib<\/groupId>\r\n\s+<artifactId>lib<\/artifactId>\r\n\s+<scope>compile<\/scope>/u); assert.match(list.document.getText(), /import org\.lib\.Crate;/u);
});

test('Add Maven dependency opens the search at the class and writes what is chosen', async t => {
  let asked; const later = {}, answers = { [WINDOW]: async request => { asked = request; let state; do state = await later.commands.get(request.check)(request.token, { kind: 'class', text: 'Crate' }); while (state.again); return later.isCancelled ? undefined : { action: 'refactor', values: { found: state.options.found.at(later.row ?? 0).id } }; } };
  const s = shop(t, { answers, projects: { app: {} }, files: { 'app/pom.xml': pom('app'), 'app/src/main/java/org/app/Main.java': use }, jars: f => { f.maven('home/.m2/repository', 'org.far:far:7', classes('org.far.Crate', 'org.far.CrateList')); } }); later.commands = s.commands;
  const list = await s.fixes('app/src/main/java/org/app/Main.java', 'Crate'); assert.deepEqual(list.titles, ['Add Maven dependency…']); later.isCancelled = true; assert.equal(await list.run('Add Maven dependency…'), false); assert.equal(s.read('app/pom.xml'), pom('app')); assert.deepEqual([asked.items[0].value, asked.items[1].value], ['class', 'Crate']);
  later.isCancelled = false; assert.equal(await list.run('Add Maven dependency…'), true); assert.match(s.read('app/pom.xml'), /<artifactId>far<\/artifactId>\r\n\s+<version>7<\/version>/u); assert.match(list.document.getText(), /import org\.far\.Crate;/u);
  // The same once more is there already.
  assert.equal(await list.run('Add Maven dependency…'), false); assert.match(s.told.at(-1)[1], /already/u);
});

test('Gradle modules get a line in their script, in Groovy and in Kotlin', async t => {
  const files = { 'settings.gradle.kts': 'include(":app", ":core", ":old")\n', 'app/build.gradle.kts': 'plugins { java }\n\ndependencies {\n    // none\n}\n', 'core/build.gradle': "plugins { id 'java' }\n", 'old/build.gradle': "plugins { id 'java' }\n", 'app/src/main/java/org/app/Main.java': use, 'old/src/test/java/org/app/OldTest.java': use, 'core/src/main/java/org/core/Crate.java': 'package org.core;\npublic record Crate() {}\n' };
  const s = shop(t, { projects: { app: { tool: 'gradle' }, core: { tool: 'gradle', libraries: ['lib'] }, old: { tool: 'gradle' } }, files, jars: f => ({ lib: f.gradle('home/.gradle/caches/modules-2/files-2.1', 'org.lib:lib:1', classes('org.lib.Crate', 'org.lib.Other')) }) });
  const list = await s.fixes('app/src/main/java/org/app/Main.java', 'Crate'); assert.deepEqual(list.titles, ["Add dependency on module 'core'", "Add 'Gradle: org.lib:lib:1' to classpath", 'Add Gradle dependency…']);
  assert.equal(await list.run("Add dependency on module 'core'"), true); assert.equal(s.read('app/build.gradle.kts'), files['app/build.gradle.kts'].replace('// none\n', '// none\n    implementation(project(":core"))\n')); assert.deepEqual(s.reloads, [['build.gradle.kts', 'gradle', true]]);
  assert.equal(await (await s.fixes('old/src/test/java/org/app/OldTest.java', 'Crate')).run("Add 'Gradle: org.lib:lib:1' to classpath"), true); assert.equal(s.read('old/build.gradle'), "plugins { id 'java' }\n\ndependencies {\n    testImplementation 'org.lib:lib:1'\n}\n");
});

test('modules with a module file get a line there: another module, a project library, a JAR of another module', async t => {
  const jars = '<orderEntry type="module-library">\n      <library>\n        <CLASSES>\n          <root url="jar://$MODULE_DIR$/../lib/loose.jar!/" />\n        </CLASSES>\n        <JAVADOC />\n        <SOURCES />\n      </library>\n    </orderEntry>', files = { 'app/app.iml': iml(roots(src), [sdk, own]).replaceAll('\n', '\r\n'), 'core/core.iml': iml(roots(src), [sdk, own, '<orderEntry type="library" name="alpha" level="project" />', jars]), '.idea/libraries/alpha.xml': library('alpha', 'alpha'),
    '.idea/modules.xml': '<project version="4"><component name="ProjectModuleManager"><modules><module fileurl="file://$PROJECT_DIR$/app/app.iml" filepath="$PROJECT_DIR$/app/app.iml" /><module fileurl="file://$PROJECT_DIR$/core/core.iml" filepath="$PROJECT_DIR$/core/core.iml" /></modules></component></project>', 'app/src/org/app/Main.java': use.replace('Crate crate', 'Crate crate; Alpha alpha; Loose loose'), 'core/src/org/core/Crate.java': 'package org.core;\npublic class Crate {}\n', ...Object.fromEntries(['app', 'core'].flatMap(name => [[`${name}/.project`, `<projectDescription><name>${name}</name></projectDescription>`], [`${name}/.classpath`, '<classpath><classpathentry kind="output" path=".rocketbrain-jdt-out"/></classpath>']])) };
  const s = shop(t, { projects: { app: { tool: 'java' }, core: { tool: 'java' } }, files, jars: f => { f.write('p/lib/alpha.jar', classes('org.alpha.Alpha')); f.write('p/lib/loose.jar', classes('org.loose.Loose')); } }), file = 'app/src/org/app/Main.java', entries = () => readModule(s.f.at('p/app/app.iml'), s.f.at('p')).entries.slice(2).map(item => [item.type, item.name, item.scope]);
  const crate = await s.fixes(file, 'Crate'); assert.deepEqual(crate.titles, ["Add dependency on module 'core'"]); assert.equal(await crate.run("Add dependency on module 'core'"), true); assert.deepEqual(entries(), [['module', 'core', 'Compile']]); assert.deepEqual(s.synced, ['sync', 'refresh']);
  const alpha = await s.fixes(file, 'Alpha'); assert.deepEqual(alpha.titles, ["Add 'alpha' to classpath"]); assert.equal(await alpha.run("Add 'alpha' to classpath"), true); const loose = await s.fixes(file, 'Loose'); assert.deepEqual(loose.titles, ["Add 'loose.jar' to classpath"]); assert.equal(await loose.run("Add 'loose.jar' to classpath"), true);
  assert.deepEqual(entries(), [['module', 'core', 'Compile'], ['library', 'alpha', 'Compile'], ['jars', undefined, 'Compile']]); const text = s.read('app/app.iml'); assert.ok(!/[^\r]\n/u.test(text)); assert.match(text, /jar:\/\/\$MODULE_DIR\$\/\.\.\/lib\/loose\.jar!\//u); assert.match(crate.document.getText(), /import org\.alpha\.Alpha;\nimport org\.core\.Crate;\nimport org\.loose\.Loose;/u);
});

test('an import that leads nowhere counts by its whole name, other problems have no fixes', async t => {
  const main = 'package org.app;\n\nimport org.core.Crate;\n\npublic class Main { Crate c; Object o = nothing; }\n', s = shop(t, { projects: { app: {}, core: {}, more: {} }, files: { 'pom.xml': root, 'app/pom.xml': pom('app'), 'core/pom.xml': pom('core'), 'more/pom.xml': pom('more'), 'app/src/main/java/org/app/Main.java': main, 'core/src/main/java/org/core/Crate.java': 'package org.core;\npublic class Crate {}', 'more/src/main/java/org/more/Crate.java': 'package org.more;\npublic class Crate {}' } }), file = 'app/src/main/java/org/app/Main.java';
  const all = ["Add dependency on module 'core'", 'Add Maven dependency…']; assert.deepEqual((await s.fixes(file, 'Crate')).titles, all); const list = await s.fixes(file, 'org.core', { code: '268435846', message: 'The import org.core cannot be resolved' }); assert.deepEqual(list.titles, all);
  assert.deepEqual((await s.fixes(file, 'nothing', { code: '33554515', message: 'nothing cannot be resolved to a variable' })).titles, []); assert.deepEqual((await s.fixes(file, 'Main', { code: '1', message: 'Main is wrong' })).titles, []);
  assert.equal(await list.run(all[0]), true); assert.equal(list.document.getText(), main);
});

test('one of several classes is asked for, a failed reload is told, and an untrusted project has no fixes', async t => {
  const files = { 'pom.xml': root, 'app/pom.xml': pom('app'), 'core/pom.xml': pom('core'), 'app/src/main/java/org/app/Main.java': use, 'core/src/main/java/org/a/Crate.java': 'package org.a;\npublic class Crate {}', 'core/src/main/java/org/b/Crate.java': 'package org.b;\npublic class Crate {}' }, projects = { app: {}, core: {} }; let answer, rows;
  const s = shop(t, { files, projects, fails: 'the engine is busy', answers: { [CHOOSE]: request => { rows = request.rows.map(row => row.label); return answer; } } }), list = await s.fixes('app/src/main/java/org/app/Main.java', 'Crate'), [title] = list.titles;
  assert.equal(await list.run(title), false); assert.equal(s.read('app/pom.xml'), files['app/pom.xml']); answer = rows.indexOf('org.b.Crate'); assert.equal(await list.run(title), true); assert.match(list.document.getText(), /import org\.b\.Crate;/u); assert.match(s.told.at(-1)[1], /is written, but app was not loaded again: the engine is busy/u);
  const closed = shop(t, { files, projects, isTrusted: false }); assert.deepEqual((await closed.fixes('app/src/main/java/org/app/Main.java', 'Crate')).titles, []); assert.equal(await closed.commands.get(ADD)({ uri: closed.documents[0].uri.toString(), name: 'Crate', id: 'search' }), false); assert.match(closed.told[0][1], /Trust this project/u); assert.equal(fs.readFileSync(closed.f.at('p/app/pom.xml'), 'utf8'), files['app/pom.xml']);
});
