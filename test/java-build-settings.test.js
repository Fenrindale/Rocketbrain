'use strict';

// The settings of the pages Compiler, Annotation Processors, Excludes and Validation in the files of a project, and what they mean for the Java engine (docs/desktop-05870-build-settings.md).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { PATTERNS, checkedBuild, freshProfile, macroOf, pathOf, patternsFor, processingFiles, profileOf, readBuild, resourceFilter, writeBuild } = require('../src/java/build-settings');
const { changedClasspath, processorPath, putProcessing, readClasspath } = require('../src/java/engine-classpaths');
const { classpathOf, meaningOf, syncClasspaths } = require('../src/java/iml-classpath');

/** A JAR file with these texts, not packed. */
function zip(files) {
  const parts = [], list = []; let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const label = Buffer.from(name), data = Buffer.from(text), head = Buffer.alloc(30), entry = Buffer.alloc(46); head.writeUInt32LE(0x04034b50, 0); entry.writeUInt32LE(0x02014b50, 0);
    for (const [part, from] of [[head, 18], [entry, 20]]) { part.writeUInt32LE(data.length, from); part.writeUInt32LE(data.length, from + 4); part.writeUInt16LE(label.length, from + 8); } entry.writeUInt32LE(at, 42);
    parts.push(head, label, data); list.push(entry, label); at += 30 + label.length + data.length;
  }
  const end = Buffer.alloc(22), names = Buffer.concat(list); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(names.length, 12); end.writeUInt32LE(at, 16); return Buffer.concat([...parts, names, end]);
}
const root = path.join(os.tmpdir(), 'rb-build-settings'), at = (...names) => path.join(root, ...names);
const project = (...lines) => ['<?xml version="1.0" encoding="UTF-8"?>', '<project version="4">', ...lines, '</project>', ''].join('\n');
const plainOf = state => { const { told, ...rest } = state; return rest; };
const save = (texts, change) => { const state = plainOf(readBuild(texts, root)); change(state); const wanted = checkedBuild(JSON.parse(JSON.stringify(state))); assert.ok(wanted); return writeBuild(texts, wanted, root); };

test('without files the settings are those that IntelliJ IDEA starts with, and nothing is written for them', () => {
  const state = readBuild({}, root); assert.deepEqual(plainOf(state), { clear: true, patterns: PATTERNS, excludes: [], validation: [], profiles: [freshProfile('Default', true)] });
  assert.deepEqual(state.profiles[0], { name: 'Default', isDefault: true, enabled: false, procOnly: false, main: 'generated', test: 'generated_tests', toRoot: false, fromClasspath: true, asModules: false, path: [], processors: [], options: [], modules: [] });
  assert.deepEqual(state.told, { notNull: true, follows: true, parallel: 'Automatic', heap: '700', options: '', ownHeap: '', ownOptions: '' }); assert.deepEqual(save({}, () => {}), {});
});

// Both texts were written by IntelliJ IDEA 2026.3.
const PROFILES = project('  <component name="CompilerConfiguration">', '    <annotationProcessing>', '      <profile default="true" name="Default" enabled="true">', '        <option name="mark.word" value="pine" />', '        <processor name="marks.MarkProcessor" />',
  '        <processorPath useClasspath="false">', '          <entry name="$PROJECT_DIR$/lib/marks.jar" />', '        </processorPath>', '      </profile>', '      <profile name="Second" enabled="true" procOnly="true">', '        <sourceOutputDir name="gen" />', '        <sourceTestOutputDir name="gentest" />',
  '        <outputRelativeToContentRoot value="true" />', '        <processorPath useClasspath="false" useProcessorModulePath="true">', '          <entry name="lib/marks.jar" />', '        </processorPath>', '        <module name="tools" />', '      </profile>', '    </annotationProcessing>', '  </component>');
const EXCLUDES = project('  <component name="CompilerConfiguration">', '    <excludeFromCompile>', '      <file url="file://$PROJECT_DIR$/src/shop/broken/Broken.java" />', '      <directory url="file://$PROJECT_DIR$/test" includeSubdirectories="true" />', '    </excludeFromCompile>', '  </component>');

test('the profiles of annotation processors are read and written as IntelliJ IDEA has them', () => {
  const state = readBuild({ compiler: PROFILES }, root), [first, second] = state.profiles;
  assert.deepEqual([first.enabled, first.fromClasspath, first.path, first.processors, first.options], [true, false, [at('lib', 'marks.jar')], ['marks.MarkProcessor'], [{ name: 'mark.word', value: 'pine' }]]);
  assert.deepEqual([second.name, second.procOnly, second.main, second.test, second.toRoot, second.asModules, second.path, second.modules], ['Second', true, 'gen', 'gentest', true, true, ['lib/marks.jar'], ['tools']]);
  assert.equal(profileOf(state, 'tools'), second); assert.equal(profileOf(state, 'shop'), first);
  assert.equal(save({}, now => { now.profiles = JSON.parse(JSON.stringify(state.profiles)); }).compiler, PROFILES);
  // Only the default profile as it starts is not worth a line. A second one brings it into the file.
  assert.deepEqual(save({ compiler: PROFILES }, now => { now.profiles = [freshProfile('Default', true)]; }), { compiler: project() });
  assert.match(save({}, now => { now.profiles.push(freshProfile('Third')); }).compiler, /<annotationProcessing>\n {6}<profile default="true" name="Default" \/>\n {6}<profile name="Third" \/>\n {4}<\/annotationProcessing>/u);
});
test('a profile that nobody touched keeps what else stands in it', () => {
  const compiler = PROFILES.replace('        <module name="tools" />', '        <kept by="another version" />\n        <module name="tools" />'), next = save({ compiler }, now => { now.profiles[0].enabled = false; }).compiler;
  assert.equal(next, compiler.replace('name="Default" enabled="true"', 'name="Default"')); assert.ok(next.includes('<kept by="another version" />'));
});
test('files and folders that are left out are read and written as IntelliJ IDEA has them, before the other parts', () => {
  const state = readBuild({ compiler: EXCLUDES }, root); assert.deepEqual(state.excludes, [{ path: at('src', 'shop', 'broken', 'Broken.java'), isFolder: false, deep: false }, { path: at('test'), isFolder: true, deep: true }]);
  assert.equal(save({}, now => { now.excludes = state.excludes; }).compiler, EXCLUDES); assert.deepEqual(save({ compiler: EXCLUDES }, now => { now.excludes = []; }), { compiler: project() });
  const both = save({ compiler: PROFILES }, now => { now.excludes = state.excludes; }).compiler; assert.ok(both.indexOf('<excludeFromCompile>') < both.indexOf('<annotationProcessing>'));
  assert.equal(save({ compiler: EXCLUDES }, now => { now.excludes[1].deep = false; }).compiler, EXCLUDES.replace('includeSubdirectories="true"', 'includeSubdirectories="false"'));
});
test('the files of validation go into misc.xml and leave the other components alone', () => {
  const misc = project('  <component name="ProjectRootManager" version="2" project-jdk-name="25" />'), next = save({ misc }, now => { now.validation = [{ path: at('src', 'shop', 'Shelf.java'), isFolder: false, deep: false }]; });
  assert.deepEqual(next, { misc: project('  <component name="ExcludeFromValidation">', '    <file url="file://$PROJECT_DIR$/src/shop/Shelf.java" />', '  </component>', '  <component name="ProjectRootManager" version="2" project-jdk-name="25" />') });
  assert.deepEqual(save(next, now => { now.validation = []; }), { misc });
});
test('the choices for this computer go into workspace.xml, and building after a change only when somebody has chosen', () => {
  const next = save({}, now => { now.clear = false; now.auto = false; }); assert.deepEqual(next, { workspace: project('  <component name="CompilerWorkspaceConfiguration">', '    <option name="CLEAR_OUTPUT_DIRECTORY" value="false" />', '    <option name="MAKE_PROJECT_ON_SAVE" value="false" />', '  </component>') });
  assert.equal(readBuild({}, root).auto, undefined); assert.equal(readBuild(next, root).auto, false); assert.match(save(next, now => { now.auto = true; }).workspace, /MAKE_PROJECT_ON_SAVE" value="true"/u);
  assert.deepEqual(save(next, now => { now.clear = true; }), { workspace: project('  <component name="CompilerWorkspaceConfiguration">', '    <option name="MAKE_PROJECT_ON_SAVE" value="false" />', '  </component>') });
  const told = readBuild({ compiler: project('  <component name="CompilerConfiguration">', '    <option name="BUILD_PROCESS_HEAP_SIZE" value="900" />', '    <option name="PARALLEL_COMPILATION_OPTION" value="Disabled" />', '    <addNotNullAssertions enabled="false" />', '  </component>'), workspace: project('  <component name="CompilerWorkspaceConfiguration">', '    <option name="COMPILER_PROCESS_HEAP_SIZE" value="800" />', '    <option name="REBUILD_ON_DEPENDENCY_CHANGE" value="false" />', '  </component>') }, root).told;
  assert.deepEqual(told, { notNull: false, follows: false, parallel: 'No', heap: '900', options: '', ownHeap: '800', ownOptions: '' });
});
test('patterns of resources are written as a whole when one differs', () => {
  const next = save({}, now => { now.patterns.push('!?*.md'); }).compiler; assert.equal(next.match(/<entry /gu).length, PATTERNS.length + 1); assert.match(next, /<wildcardResourcePatterns>\n {6}<entry name="!\?\*\.java" \/>/u);
  assert.deepEqual(save({ compiler: next }, now => { now.patterns = [...PATTERNS]; }), { compiler: project() }); const none = save({}, now => { now.patterns = []; }); assert.match(none.compiler, /<wildcardResourcePatterns \/>/u); assert.deepEqual(readBuild(none, root).patterns, []);
});
test('paths go with the macros of a project, and one that nobody knows stays as it is', () => {
  assert.equal(macroOf(at('lib', 'a.jar'), root), '$PROJECT_DIR$/lib/a.jar'); assert.equal(macroOf(path.join(root, '..', 'a.jar'), root), '$PROJECT_DIR$/../a.jar'); assert.equal(macroOf(root, root), '$PROJECT_DIR$'); assert.equal(macroOf('lib\\a.jar'.replaceAll('\\', path.sep), root), 'lib/a.jar');
  assert.equal(pathOf('$PROJECT_DIR$/lib/a.jar', root), at('lib', 'a.jar')); assert.equal(pathOf('$USER_HOME$/a.jar', root, at('home')), at('home', 'a.jar')); assert.equal(pathOf('$MAVEN_REPOSITORY$/org/a.jar', root), '$MAVEN_REPOSITORY$/org/a.jar'); assert.equal(pathOf('lib/a.jar', root), 'lib/a.jar');
  const compiler = project('  <component name="CompilerConfiguration">', '    <excludeFromCompile>', '      <file url="file://$MODULE_DIR$/A.java" />', '    </excludeFromCompile>', '  </component>'), next = save({ compiler }, now => { now.excludes.push({ path: at('B.java'), isFolder: false, deep: false }); });
  assert.match(next.compiler, /\$MODULE_DIR\$\/A\.java" \/>\n {6}<file url="file:\/\/\$PROJECT_DIR\$\/B\.java"/u);
});
test('settings that the files cannot hold are refused', () => {
  const good = () => plainOf(readBuild({ compiler: PROFILES }, root)), is = change => { const state = good(); change(state); return checkedBuild(state) !== undefined; };
  assert.ok(is(() => {})); assert.ok(!is(state => { state.clear = 'yes'; })); assert.ok(!is(state => { state.profiles.shift(); })); assert.ok(!is(state => { state.profiles[1].name = 'Default'; })); assert.ok(!is(state => { state.profiles[1].main = '../out'; })); assert.ok(!is(state => { state.profiles[1].main = 'C:/out'; }));
  assert.ok(!is(state => { state.excludes = [{ path: 'src/A.java', isFolder: false, deep: false }]; })); assert.ok(!is(state => { state.excludes = [{ path: at('A.java'), isFolder: false, deep: false }, { path: at('A.java'), isFolder: false, deep: false }]; })); assert.ok(!is(state => { state.profiles.push({ ...freshProfile('Third'), modules: ['tools'] }); }));
  assert.throws(() => readBuild({ compiler: '<project version="4"><component' }, root), /compiler\.xml is not well-formed/u); assert.throws(() => readBuild({ workspace: '<other/>' }, root), /workspace\.xml is not that of a project/u);
});

test('what is left out becomes patterns of the source folders that it touches', () => {
  const src = at('src'), of = (...excludes) => patternsFor(src, excludes.map(([file, deep]) => ({ path: file, isFolder: deep !== undefined, deep: deep === true })));
  assert.deepEqual(of([at('src', 'shop', 'A.java')]), ['shop/A.java']); assert.deepEqual(of([at('src', 'shop'), true]), ['shop/']); assert.deepEqual(of([at('src', 'shop'), false]), ['shop/*.*']); assert.deepEqual(of([at('test'), true], [at('src-old'), true]), []);
  assert.deepEqual(of([src, true]), ['**']); assert.deepEqual(of([src, false]), ['*.*']); assert.deepEqual(of([root, true], [at('src', 'shop'), true]), ['**']); assert.deepEqual(of([root, false]), []);
});
test('patterns with ! hold resources back, and the engine has nothing for the others', () => {
  assert.deepEqual(resourceFilter(PATTERNS), { unused: [] }); assert.deepEqual(resourceFilter([]), { filter: '*', unused: [] }); assert.deepEqual(resourceFilter(['!?*.md', '!notes.txt']), { filter: '?*.md,notes.txt', unused: [] }); assert.deepEqual(resourceFilter(['?*.properties', '!?*.md', '!res/?*.xml']), { filter: '?*.md', unused: ['?*.properties', '!res/?*.xml'] });
});
test('the options of processors are written as Java reads its properties', () => {
  const { factory, preferences } = processingFiles({ main: 'generated', test: '_/gen tests', jars: [at('a & b', 'x.jar')], options: [{ name: 'a b=c', value: ' C:\\한글\ud83d\ude00' }] });
  assert.ok(factory.includes(`id="${at('a & b', 'x.jar').split(path.sep).join('/').replace('&', '&amp;')}"`)); assert.ok(preferences.includes('org.eclipse.jdt.apt.genTestSrcDir=_/gen tests\n')); assert.ok(preferences.includes('processorOptions/a\\ b\\=c=\\ C\\:\\\\\\uD55C\\uAE00\\uD83D\\uDE00\n'));
});

const MAVEN = ['<?xml version="1.0" encoding="UTF-8"?>', '<classpath>', '\t<classpathentry kind="src" output="target/classes" path="src/main/java">', '\t\t<attributes>', '\t\t\t<attribute name="optional" value="true"/>', '\t\t</attributes>', '\t</classpathentry>', '\t<classpathentry excluding="**" kind="src" output="target/classes" path="src/main/resources"/>', '\t<classpathentry kind="src" path="/other"/>', '\t<classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER"/>', '\t<classpathentry kind="output" path="target/classes"/>', '</classpath>', ''].join('\n');
test('a class path that the engine made gets the patterns with a mark, and loses them without a trace', () => {
  const folderOf = name => at(name), excludes = [{ path: at('src', 'main', 'java', 'a', 'B.java'), isFolder: false, deep: false }], next = changedClasspath(MAVEN, { folderOf, excludes });
  assert.match(next, /output="target\/classes" path="src\/main\/java" excluding="a\/B\.java">[\s\S]*?<attribute name="rocketbrain\.excluding" value="a\/B\.java"\/>/u); assert.match(next, /<classpathentry excluding="\*\*" kind="src" output="target\/classes" path="src\/main\/resources"\/>/u);
  assert.equal(changedClasspath(next, { folderOf, excludes }), next); assert.equal(meaningOf(changedClasspath(next, { folderOf })), meaningOf(MAVEN));
  // Patterns of the build file stay, also when the settings name the same.
  const own = MAVEN.replace('path="src/main/java">', 'path="src/main/java" excluding="a/B.java|c/">'); assert.equal(changedClasspath(own, { folderOf, excludes }), own);
  const more = changedClasspath(own, { folderOf, excludes: [{ path: at('src', 'main', 'java', 'd'), isFolder: true, deep: true }] }); assert.match(more, /excluding="a\/B\.java\|c\/\|d\/"/u); assert.match(changedClasspath(more, { folderOf }), /excluding="a\/B\.java\|c\/"/u);
});
test('the folders of generated sources come and go with the processors', () => {
  const generated = [{ path: 'generated' }, { path: 'generated_tests', isTest: true, output: 'bin-tests' }], next = changedClasspath(MAVEN, { folderOf: name => at(name), generated });
  assert.match(next, /<classpathentry kind="src" path="generated"><attributes><attribute name="optional" value="true"\/><attribute name="rocketbrain\.generated"/u); assert.match(next, /output="bin-tests" path="generated_tests"/u);
  assert.equal(meaningOf(changedClasspath(next, { folderOf: name => at(name), generated })), meaningOf(next)); assert.equal(meaningOf(changedClasspath(next, { folderOf: name => at(name) })), meaningOf(MAVEN));
  const excludes = [{ path: at('src', 'main', 'java', 'x'), isFolder: true, deep: true }], both = changedClasspath(next, { folderOf: name => at(name), generated, excludes }); assert.match(both, /path="generated"/u); assert.match(both, /excluding="x\/"/u);
  assert.deepEqual(readClasspath('<classpath><classpathentry kind="lib" path="c:/a/b.jar"/><classpathentry kind="src" output="bin-tests" path="_/test"/></classpath>'), { jars: [path.normalize('c:/a/b.jar')], testOutput: 'bin-tests' });
});

const folderFor = t => { const folder = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-build-settings-'))); t.after(() => fs.rmSync(folder, { recursive: true, force: true })); return folder; };
const jar = (file, names) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, zip(names ? { 'META-INF/services/javax.annotation.processing.Processor': `# made here\n${names.join('\n')}\n` } : { 'a/B.txt': 'x' })); return file; };
test('the processor path of a profile has JAR files with the processors that it names', t => {
  const top = folderFor(t), one = jar(path.join(top, 'one.jar'), ['a.One']), two = jar(path.join(top, 'two.jar'), ['b.Two', 'b.Three']), none = jar(path.join(top, 'none.jar')), of = (more, libraries = [one, two, none]) => processorPath({ ...freshProfile('Default', true), enabled: true, ...more }, { root: top, libraries });
  assert.deepEqual(of({}), { jars: [one, two, none], problems: [] }); assert.deepEqual(of({}, [none]), { jars: [], problems: [] }); assert.deepEqual(of({ enabled: false }), { jars: [], problems: [] });
  assert.deepEqual(of({ processors: ['b.Two'] }), { jars: [two, none], problems: [] }); assert.deepEqual(of({ processors: ['c.Four'] }), { jars: [], problems: ['No JAR file of the processor path has the annotation processor c.Four.'] });
  assert.deepEqual(of({ fromClasspath: false, path: ['one.jar', path.join(top, 'gone.jar'), path.join(top, 'classes')] }), { jars: [one], problems: [`The Java engine takes annotation processors from JAR files only: ${path.join(top, 'classes')}`] });
});
test('the engine is given the processors of a project once, and they are taken away again', t => {
  const top = folderFor(t), wanted = { main: 'generated', test: 'generated_tests', folders: [path.join(top, 'made', 'generated'), path.join(top, 'made', 'generated_tests')], jars: [path.join(top, 'one.jar')], options: [] };
  assert.equal(putProcessing(top, undefined), false); assert.deepEqual(fs.readdirSync(top), []); assert.equal(putProcessing(top, wanted), true); assert.ok(fs.existsSync(wanted.folders[1])); assert.equal(putProcessing(top, wanted), false);
  assert.equal(putProcessing(top, { ...wanted, options: [{ name: 'a', value: 'b' }] }), true); assert.equal(putProcessing(top, undefined), true); assert.ok(!fs.existsSync(path.join(top, '.factorypath'))); assert.match(fs.readFileSync(path.join(top, '.settings', 'org.eclipse.jdt.apt.core.prefs'), 'utf8'), /aptEnabled=false/u); assert.equal(putProcessing(top, undefined), false);
  // What the processors made goes with them, or when it is made elsewhere. What stands in the project stays there.
  const made = [path.join(top, 'made', 'generated', 'shop', 'A.java'), path.join(top, 'made', '한 글', 'B.java')], ownOf = name => name.startsWith('_/') ? undefined : path.join(top, 'made', name), make = () => { for (const file of made) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, ''); } }, there = () => made.map(file => fs.existsSync(file));
  const two = { ...wanted, test: '한 글', folders: [wanted.folders[0], path.dirname(made[1])] }; make(); assert.equal(putProcessing(top, two, ownOf), true); assert.deepEqual(there(), [true, true], 'nobody had made it before');
  assert.equal(putProcessing(top, wanted, ownOf), true); assert.deepEqual(there(), [true, false]); assert.equal(putProcessing(top, undefined, ownOf), true); assert.deepEqual(there(), [false, false]); assert.ok(fs.existsSync(wanted.folders[0])); make(); putProcessing(top, undefined, ownOf); assert.deepEqual(there(), [true, true]);
  putProcessing(top, { ...two, main: '_/generated' }, ownOf); putProcessing(top, undefined, ownOf); assert.deepEqual(there(), [true, false]);
});

test('the class path of module files holds back what is left out and has the folders of the processors', t => {
  const top = folderFor(t), src = path.join(top, 'src'), tests = path.join(top, 'test'); for (const folder of [src, tests]) fs.mkdirSync(folder); const lib = jar(path.join(top, 'lib', 'one.jar'), ['a.One']);
  const module = { name: 'shop', dir: top, contents: [{ path: top, roots: [{ path: src, kind: 'source' }, { path: tests, kind: 'test' }], excluded: [], patterns: [] }], entries: [{ type: 'jars', scope: 'Compile', roots: [{ kind: 'classes', path: lib }] }] };
  const asked = [], how = { base: top, prefix: '_/', outputs: { main: 'bin', tests: 'bin-tests' }, libraries: [] }, made = classpathOf([module], { ...how, excludes: [{ path: path.join(src, 'a'), isFolder: true, deep: true }], processing: jars => { asked.push(...jars); return { main: '_/src/gen', test: '_/gentest', folders: [path.join(src, 'gen'), path.join(top, 'gentest')] }; } });
  assert.deepEqual(asked, [lib]); assert.match(made.text, /<classpathentry excluding="a\/\|gen\/" kind="src" path="_\/src">/u); assert.match(made.text, /kind="src" path="_\/src\/gen"><attributes><attribute name="optional" value="true"\/><\/attributes>/u); assert.match(made.text, /output="bin-tests" path="_\/gentest"/u);
  const before = classpathOf([module], how); assert.equal(before.made, undefined); assert.ok(!before.text.includes('excluding'));
});
test('a module of Maven is found in the storage of the engine by its place', t => {
  const top = folderFor(t), data = path.join(top, 'data'), own = path.join(data, '.metadata', '.plugins', 'org.eclipse.core.resources', '.projects', 'shop'), module = path.join(top, '한 글', 'shop'); fs.mkdirSync(own, { recursive: true }); fs.mkdirSync(path.join(module, 'src', 'main', 'java'), { recursive: true });
  const place = Buffer.from(`URI//file:/${module.split(path.sep).join('/').replace(/^\//u, '').replaceAll(' ', '%20')}`), head = Buffer.alloc(18); head.writeUInt16BE(place.length, 16); fs.writeFileSync(path.join(own, '.location'), Buffer.concat([head, place, Buffer.from([0, 0, 0, 0])])); fs.writeFileSync(path.join(own, '.classpath'), MAVEN);
  const excludes = [{ path: path.join(module, 'src', 'main', 'java', 'A.java'), isFolder: false, deep: false }], sync = list => syncClasspaths({ data, roots: [], maven: [module], settingsOf: () => ({ excludes: list, processing: () => undefined }) });
  assert.deepEqual(sync(excludes).changed, [{ root: module, file: path.join(own, '.classpath'), isWatched: true }]); assert.match(fs.readFileSync(path.join(own, '.classpath'), 'utf8'), /excluding="A\.java"/u); assert.deepEqual(sync(excludes).changed, []); assert.equal(sync([]).changed.length, 1); assert.equal(meaningOf(fs.readFileSync(path.join(own, '.classpath'), 'utf8')), meaningOf(MAVEN));
});
