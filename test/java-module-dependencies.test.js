'use strict';

// Dependencies, libraries and content roots of IntelliJ IDEA modules (docs/desktop-05730-module-dependencies.md): the lines of the module and
// library files, the classpath the Java engine gets from them, and what Apply of Project Structure writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const test = require('node:test');
const { changedModule, readLibraries, readModule } = require('../src/java/iml-modules');
const { engineFolder, meaningOf, syncClasspaths } = require('../src/java/iml-classpath');
const { createModuleClasspaths } = require('../src/java/iml-classpath-vscode');
const { applyImlLayout, isDescribed } = require('../src/java/iml-layout');
const { describeNewModule, describeProjectFolder } = require('../src/java/iml-engine-files');
const { inspectEclipseMetadata } = require('../src/java/eclipse-isolated-model');
const { folderRole } = require('../src/java/folder-roles');
const { filesIn, rootKinds, sourceFoldersIn } = require('../src/java/project-structure-modules');
const { zipArchive } = require('../src/zip-writer');
const { alpha, iml, own, project, roots, sdk, src, structure, tag, tests } = require('./helpers/module-project');

/** What the engine keeps of a folder of sources in its storage. */
function engineOf(t, root) {
  const data = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-module-data-'))), folder = path.join(data, '.metadata', '.plugins', 'org.eclipse.core.resources', '.projects', 'app_1');
  t.after(() => fs.rmSync(data, { recursive: true, force: true }));
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, '.project'), `<projectDescription><name>app_1</name><linkedResources>\n<link>\n<name>_</name>\n<type>2</type>\n<location>${root.split(path.sep).join('/')}/</location>\n</link>\n</linkedResources></projectDescription>`);
  fs.writeFileSync(path.join(folder, '.classpath'), '<?xml version="1.0" encoding="UTF-8"?>\n<classpath>\n\t<classpathentry kind="src" path="_/src"/>\n\t<classpathentry kind="output" path="bin"/>\n</classpath>\n');
  return { data, folder, classpath: () => fs.readFileSync(path.join(folder, '.classpath'), 'utf8') };
}

test('dependencies are written as IntelliJ IDEA 2026.3 wrote them, and the other lines keep their text', t => {
  const { root, at } = project(t, { 'app/app.iml': iml(roots(src), [sdk, own, '<orderEntry   type="library" name="alpha" level="project"/>']) }), module = readModule(at('app/app.iml'), root), [jdk, sources, first] = module.entries;
  assert.deepEqual([jdk, sources, first], [{ ref: 0, type: 'sdk' }, { ref: 1, type: 'source' }, { ref: 2, scope: 'Compile', exported: false, type: 'library', name: 'alpha', level: 'project' }]);
  const text = changedModule(module, { entries: [jdk, { type: 'module', name: 'core', scope: 'Runtime', exported: true }, sources, { type: 'jars', roots: [{ kind: 'classes', path: at('lib/gamma.jar') }], scope: 'Test', exported: true }, first,
    { type: 'library', name: 'be&ta', level: 'project', scope: 'Provided', exported: true }] });
  assert.equal(text, iml(roots(src), [sdk, '<orderEntry type="module" module-name="core" exported="" scope="RUNTIME" />', own, '<orderEntry type="module-library" exported="" scope="TEST">', '  <library>', '    <CLASSES>',
    '      <root url="jar://$MODULE_DIR$/../lib/gamma.jar!/" />', '    </CLASSES>', '    <JAVADOC />', '    <SOURCES />', '  </library>', '</orderEntry>', '<orderEntry   type="library" name="alpha" level="project"/>',
    '<orderEntry type="library" exported="" scope="PROVIDED" name="be&amp;ta" level="project" />']));
  // A folder of classes, and a scope that goes back to Compile, which has no attribute.
  fs.writeFileSync(at('app/app.iml'), text);
  const again = readModule(at('app/app.iml'), root), back = changedModule(again, { entries: again.entries.filter(entry => entry.type !== 'library').map(entry => entry.type === 'module' ? { ...entry, scope: 'Compile', exported: false } : entry.type === 'jars' ? { ...entry, roots: [{ kind: 'classes', path: at('tmp') }], scope: 'Compile' } : entry) });
  assert.match(back, /<orderEntry type="module" module-name="core" \/>/u); assert.match(back, /<orderEntry type="module-library" exported="">/u); assert.match(back, /<root url="file:\/\/\$MODULE_DIR\$\/\.\.\/tmp" \/>/u);
});

test('content roots: the attributes of a changed root, sorted excluded folders, name patterns and a second content root', t => {
  const { root, at } = project(t, { 'app/app.iml': iml(roots(src, '<sourceFolder url="file://$MODULE_DIR$/res" type="java-resource" relativeOutputPath="META" />', tests, '<excludeFolder url="file://$MODULE_DIR$/tmp" />'), [sdk, own]) });
  const module = readModule(at('app/app.iml'), root), [content] = module.contents, app = (...parts) => at('app', ...parts);
  assert.deepEqual(content.roots.map(item => [path.basename(item.path), item.kind, item.generated, item.output]), [['src', 'source', false, undefined], ['res', 'resource', false, 'META'], ['test', 'test', false, undefined]]);
  const text = changedModule(module, { contents: [{ path: content.path, roots: [content.roots[0], { ...content.roots[1], kind: 'testResource' }, { ...content.roots[2], kind: 'source', generated: true }, { path: app('gen'), kind: 'test', generated: false }], excluded: [app('tmp'), app('src/shop/old')], patterns: ['*.bak', '*~'] },
    { path: at('extra'), roots: [{ path: at('extra'), kind: 'source', generated: false }], excluded: [], patterns: [] }] });
  assert.equal(text, iml([...roots(src, '<sourceFolder url="file://$MODULE_DIR$/res" type="java-test-resource" relativeOutputPath="META" />', '<sourceFolder url="file://$MODULE_DIR$/test" isTestSource="false" generated="true" />', '<sourceFolder url="file://$MODULE_DIR$/gen" isTestSource="true" />',
    '<excludeFolder url="file://$MODULE_DIR$/src/shop/old" />', '<excludeFolder url="file://$MODULE_DIR$/tmp" />', '<excludePattern pattern="*.bak" />', '<excludePattern pattern="*~" />'),
  '<content url="file://$MODULE_DIR$/../extra">', '  <sourceFolder url="file://$MODULE_DIR$/../extra" isTestSource="false" />', '</content>'], [sdk, own]));
  assert.equal(changedModule(module, { contents: module.contents, entries: module.entries }), module.text, 'nothing changed, nothing written');
  // A module file with Windows line ends keeps them; an empty root manager gets its rows.
  fs.writeFileSync(app('app.iml'), module.text.replace(/\n/gu, '\r\n'));
  const windows = changedModule(readModule(app('app.iml'), root), { contents: [] }); assert.doesNotMatch(windows, /[^\r]\n/u); assert.doesNotMatch(windows, /<content/u);
  fs.writeFileSync(app('app.iml'), '<module type="JAVA_MODULE" version="4">\n  <component name="NewModuleRootManager" inherit-compiler-output="true" />\n</module>');
  assert.equal(changedModule(readModule(app('app.iml'), root), { entries: [], contents: [{ path: app(), roots: [], excluded: [], patterns: [] }] }),
    '<module type="JAVA_MODULE" version="4">\n  <component name="NewModuleRootManager" inherit-compiler-output="true">\n    <content url="file://$MODULE_DIR$" />\n  </component>\n</module>');
});

test('the classpath of the engine: order, scopes, excluded folders and what is missing', t => {
  const jar = (name, scope = '') => `<orderEntry type="module-library"${scope}><library><CLASSES><root url="jar://$MODULE_DIR$/lib/${name}.jar!/" /></CLASSES><JAVADOC><root url="https://docs.example/api" /></JAVADOC><SOURCES><root url="jar://$MODULE_DIR$/lib/${name}-sources.jar!/" /></SOURCES></library></orderEntry>`;
  const f = project(t, { 'app.iml': iml(roots(src, tests, '<sourceFolder url="file://$MODULE_DIR$/src/gen" isTestSource="false" generated="true" />', '<sourceFolder url="file://$MODULE_DIR$/later" isTestSource="false" />', '<excludeFolder url="file://$MODULE_DIR$/src/shop/old" />', '<excludePattern pattern="*.bak" />'),
    [sdk, jar('beta', ' exported="" scope="TEST"'), own, alpha, jar('gamma', ' scope="RUNTIME"'), jar('none')]) }), engine = engineOf(t, f.root);
  fs.mkdirSync(f.at('src/gen'), { recursive: true });
  assert.equal(engineFolder(engine.data, f.root), engine.folder);
  const result = syncClasspaths({ data: engine.data, roots: [f.root] }), lines = tag(engine.classpath(), 'classpathentry'), unix = file => f.at(file).split(path.sep).join('/');
  assert.deepEqual(lines, ['<classpathentry excluding="shop/old/|gen/|**/*.bak|**/*.bak/" kind="src" path="_/src">', '<classpathentry excluding="**/*.bak|**/*.bak/" kind="src" output="bin-tests" path="_/test">', '<classpathentry excluding="**/*.bak|**/*.bak/" kind="src" path="_/src/gen">',
    '<classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER"/>', `<classpathentry exported="true" kind="lib" path="${unix('lib/beta.jar')}" sourcepath="${unix('lib/beta-sources.jar')}">`,
    `<classpathentry kind="lib" path="${unix('lib/alpha.jar')}">`, `<classpathentry kind="lib" path="${unix('lib/gamma.jar')}">`, '<classpathentry kind="output" path="bin"/>']);
  assert.match(engine.classpath(), /beta\.jar[^\n]+name="test" value="true"[^\n]+name="javadoc_location" value="https:\/\/docs\.example\/api"/u); assert.match(engine.classpath(), /gamma\.jar[^\n]+accessrule kind="nonaccessible" pattern="\*\*"/u);
  assert.deepEqual([result.fed, result.changed.map(item => item.root), result.missing.map(file => path.relative(f.root, file))], [[f.root], [f.root], ['later', path.join('lib', 'none.jar')]]);
  // The engine writes the same in its own way: that is no change.
  fs.writeFileSync(path.join(engine.folder, '.classpath'), engine.classpath().replace(/^ {2}/gmu, '\t').replace('exported="true" kind="lib"', 'kind="lib" exported="true"').replace(/"><\/classpathentry>/gu, '"/>'));
  assert.equal(syncClasspaths({ data: engine.data, roots: [f.root] }).changed.length, 0);
  assert.notEqual(meaningOf('<classpath><classpathentry kind="lib" path="a"/><classpathentry kind="lib" path="b"/></classpath>'), meaningOf('<classpath><classpathentry kind="lib" path="b"/><classpathentry kind="lib" path="a"/></classpath>'), 'the order counts');
});

test('modules that Rocketbrain has described get their classpath beside the module file and see each other', t => {
  const f = project(t, { 'app.iml': iml(roots(src), [sdk, own, alpha, '<orderEntry type="module" module-name="core" exported="" scope="TEST" />']), 'core/core.iml': iml(roots(src), [sdk, own]) });
  fs.mkdirSync(f.at('core/src'), { recursive: true });
  assert.equal(describeProjectFolder(f.root), true, 'a module with libraries and dependencies too'); assert.equal(describeNewModule({ folder: f.at('core'), name: 'core' }), true);
  assert.deepEqual([isDescribed(f.root), isDescribed(f.at('core')), isDescribed(f.at('src'))], [true, true, false]);
  assert.equal(inspectEclipseMetadata([f.root]).present, false, 'the engine starts again without a review of an Eclipse project');
  const result = syncClasspaths({ data: undefined, roots: [f.root] });
  assert.deepEqual(result.fed, [f.root, f.at('core')]);
  assert.match(f.read('.classpath'), /<classpathentry combineaccessrules="false" exported="true" kind="src" path="\/core"><attributes><attribute name="test" value="true"\/>/u); assert.match(f.read('.classpath'), /alpha\.jar/u);
  assert.equal(isDescribed(f.root), true, 'still known as a description');
  // The modules can be changed in Project Structure and with Mark Directory As.
  const engine = root => ({ uri: pathToFileURL(root).href, root, name: path.basename(root), tool: 'eclipse', natures: [], sourceRoots: [{ path: path.join(root, 'src'), scope: 'unspecified' }], outputRoots: [], libraries: [] });
  const module = applyImlLayout(engine(f.at('core')), [f.root]); assert.equal(module.described, true);
  assert.deepEqual(folderRole([module], f.at('core/src')), { role: 'source', marks: true, kinds: true, generated: false });
  fs.writeFileSync(f.at('core/.classpath'), '<classpath><classpathentry kind="output" path="bin"/></classpath>');
  assert.equal(applyImlLayout(engine(f.at('core')), [f.root]).moduleFile, undefined, 'an Eclipse project keeps its own files'); assert.equal(inspectEclipseMetadata([f.root]).present, true);
});

test('the engine is told once, asked for its answer, and told again when it makes the libraries anew', async t => {
  const f = project(t, { 'app.iml': iml(roots(src), [sdk, own, '<orderEntry type="library" scope="PROVIDED" name="alpha" level="project" />', '<orderEntry type="module-library" scope="RUNTIME"><library><CLASSES><root url="jar://$MODULE_DIR$/lib/beta.jar!/" /></CLASSES></library></orderEntry>']) }), engine = engineOf(t, f.root), sent = [];
  let paths; const running = { data: engine.data, async notify(method, value) { sent.push([method, value.uri]); setImmediate(() => paths.changed(value.uri)); }, async request(name, args) { sent.push([name, args[1]]); } };
  paths = createModuleClasspaths({ engine: () => running, roots: () => [f.root], wait: 300, pause: 5 }); t.after(() => paths.dispose());
  const uri = pathToFileURL(f.root).href, first = await paths.sync();
  assert.equal(first.changed[0].taken, true);
  assert.deepEqual(sent, [['java/projectConfigurationUpdate', uri], ['java.project.updateSettings', { 'org.eclipse.jdt.core.compiler.problem.forbiddenReference': 'error' }]]);
  await paths.sync(); assert.equal(sent.length, 2, 'nothing new, nothing told');
  const text = engine.classpath(); fs.writeFileSync(path.join(engine.folder, '.classpath'), '<classpath><classpathentry kind="output" path="bin"/></classpath>');
  paths.changed(uri); await new Promise(done => setTimeout(done, 80));
  assert.equal(engine.classpath(), text); assert.equal(sent.length, 3);
  // Provided stays out of a program and in the tests.
  const classes = path.join(engine.data, 'app_1', 'bin'), jars = [f.at('lib/alpha.jar'), f.at('lib/beta.jar')];
  assert.deepEqual(paths.withoutProvided([classes, ...jars], 'app_1'), [classes, jars[1]]); assert.deepEqual(paths.withoutProvided([classes, ...jars], ''), [classes, jars[1]]);
  assert.deepEqual(paths.withoutProvided([path.join(engine.data, 'app_1', 'bin-tests'), classes, ...jars], 'app_1').length, 4);
  // An engine that does not answer is not believed.
  running.notify = async () => {}; fs.writeFileSync(f.at('app.iml'), iml(roots(src), [sdk, own]));
  assert.equal((await paths.sync()).changed[0].taken, false);
});

test('Apply writes the libraries and the modules together; a renamed or deleted library is followed in every module', async t => {
  const f = project(t, { 'app.iml': iml(roots(src), [sdk, own, alpha]), 'web/web.iml': iml(roots(src), [sdk, own, '<orderEntry type="library" scope="TEST" name="alpha" level="project" />']) }), s = structure(t, f), model = await s.open();
  assert.deepEqual(model.projects.map(item => [item.name, item.part !== undefined, item.entries.map(entry => entry.name ?? entry.type), item.canDependOn]), [['app', false, ['sdk', 'source', 'alpha'], []], ['web', true, ['sdk', 'source', 'alpha'], []]]);
  const [app, web] = model.projects, [table] = model.libraries, { librariesRevision: revision } = model;
  assert.equal(table.name, 'alpha'); assert.equal(app.entries[2].library, table.id);
  const gamma = { key: 'new|1', name: 'gam two', roots: [{ kind: 'classes', path: f.at('lib/gamma.jar') }, { kind: 'jars', path: f.at('lib') }] };
  const answer = await s.save({ libraries: { revision, changed: [{ ...table, name: 'first', roots: [...table.roots, { kind: 'sources', path: f.at('lib/beta-sources.jar') }] }, gamma], removed: [] },
    modules: [{ uri: app.uri, revision: app.fileRevision, entries: [app.entries[0], { type: 'library', library: 'new|1', scope: 'Runtime' }, app.entries[1], app.entries[2]] }] });
  assert.equal(answer.status, 'applied');
  assert.deepEqual(fs.readdirSync(f.at('.idea/libraries')).sort(), ['first.xml', 'gam_two.xml']);
  assert.match(f.read('.idea/libraries/first.xml'), /<library name="first">[\s\S]*<root url="jar:\/\/\$PROJECT_DIR\$\/lib\/alpha\.jar!\/" \/>[\s\S]*<SOURCES>\n {6}<root url="jar:\/\/\$PROJECT_DIR\$\/lib\/beta-sources\.jar!\/" \/>/u);
  assert.match(f.read('.idea/libraries/gam_two.xml'), /<root url="file:\/\/\$PROJECT_DIR\$\/lib" \/>\n {4}<\/CLASSES>[\s\S]*<jarDirectory url="file:\/\/\$PROJECT_DIR\$\/lib" recursive="false" \/>/u);
  assert.deepEqual(tag(f.read('app.iml'), 'orderEntry'), [sdk, '<orderEntry type="library" scope="RUNTIME" name="gam two" level="project" />', own, '<orderEntry type="library" name="first" level="project" />']);
  assert.deepEqual(tag(f.read('web/web.iml'), 'orderEntry')[2], '<orderEntry type="library" scope="TEST" name="first" level="project" />');
  assert.equal(s.synced.length, 1, 'the engine is told once, after all files');
  const next = answer.model, first = next.libraries.find(item => item.name === 'first'); assert.equal(next.libraries.find(item => item.name === 'gam two').roots.map(item => item.kind).join(), 'classes,jars');
  await s.save({ libraries: { revision: next.librariesRevision, changed: [], removed: [first.id] } });
  assert.deepEqual([fs.readdirSync(f.at('.idea/libraries')), tag(f.read('app.iml'), 'orderEntry').length, tag(f.read('web/web.iml'), 'orderEntry').length], [['gam_two.xml'], 3, 2]);
  assert.equal(web.uri, pathToFileURL(f.at('web/web.iml')).href);
});

test('Apply refuses what does not fit and writes nothing then', async t => {
  const f = project(t), s = structure(t, f), model = await s.open(), [app] = model.projects, before = f.read('app.iml'), revision = app.fileRevision, contents = app.contents;
  const refused = async (change, message) => { await assert.rejects(s.save(change), message); assert.equal(f.read('app.iml'), before); assert.deepEqual(fs.readdirSync(f.at('.idea/libraries')), ['alpha.xml']); };
  const modules = change => ({ modules: [{ uri: app.uri, revision, ...change }] }), [content] = contents;
  await refused({ modules: [{ uri: app.uri, revision: 'old', entries: app.entries }] }, /Reopen Project Structure/u);
  await refused(modules({ entries: app.entries.slice(1) }), /stay among its dependencies/u);
  await refused(modules({ entries: [...app.entries, { type: 'module', name: 'core' }] }), /cannot be a dependency/u);
  await refused(modules({ entries: [...app.entries, { type: 'library', library: 'nothing' }] }), /Choose a library/u);
  await refused(modules({ contents: [{ ...content, excluded: [f.at('src')] }] }), /not both/u);
  await refused(modules({ contents: [{ ...content, patterns: ['a/b'] }] }), /name pattern/u);
  await refused(modules({ contents: [content, { path: path.dirname(f.root), roots: [], excluded: [], patterns: [] }] }), /workspace/u);
  await refused({ libraries: { revision: model.librariesRevision, changed: [{ key: 'new|1', name: 'alpha', roots: [] }], removed: [] } }, /already in the project/u);
  await refused({ libraries: { revision: 'old', changed: [], removed: [] } }, /libraries of the project changed/u);
  // The second file cannot be written: the first one is as before.
  fs.mkdirSync(f.at('blocked')); const library = { key: 'new|1', name: 'beta', roots: [{ kind: 'classes', path: f.at('lib/beta.jar') }] }, write = fs.writeFileSync;
  fs.writeFileSync = (file, ...rest) => { if (String(file).endsWith('app.iml') && String(rest[0]).includes('beta')) throw Error('The disk is full.'); return write(file, ...rest); };
  try { await refused({ libraries: { revision: model.librariesRevision, changed: [library], removed: [] }, ...modules({ entries: [...app.entries, { type: 'library', library: 'new|1' }] }) }, /Nothing was changed: The disk is full/u); } finally { fs.writeFileSync = write; }
  const unread = structure(t, f, { taken: false }); assert.equal((await unread.save(modules({ entries: app.entries.slice(0, 2) }))).status, 'not-confirmed');
});

test('modules that would need each other are refused, and a circle that is there already keeps nothing else out', async t => {
  const f = project(t, { 'app.iml': iml(roots(src), [sdk, own, '<orderEntry type="module" module-name="core" />']), 'core/core.iml': iml(roots(src), [sdk, own]) });
  fs.mkdirSync(f.at('core/src'), { recursive: true }); assert.equal(describeProjectFolder(f.root) && describeNewModule({ folder: f.at('core'), name: 'core' }), true);
  const s = structure(t, f, { folders: ['.', 'core'] }), { projects: [app, core] } = await s.open(), before = f.read('core/core.iml');
  assert.deepEqual([app.canDependOn, core.canDependOn], [['core'], ['app']]);
  const back = { modules: [{ uri: core.uri, revision: core.fileRevision, entries: [...core.entries, { type: 'module', name: 'app' }] }] };
  await assert.rejects(s.save(back), /need each other: app, core, app/u); assert.equal(f.read('core/core.iml'), before);
  fs.writeFileSync(f.at('core/core.iml'), before.replace(own, `${own}\n    <orderEntry type="module" module-name="app" />`));
  const now = (await s.open()).projects[1]; assert.equal((await s.save({ modules: [{ uri: now.uri, revision: now.fileRevision, entries: now.entries.map(entry => entry.type === 'module' ? { ...entry, scope: 'Test' } : entry) }] })).status, 'applied');
  assert.match(f.read('core/core.iml'), /module-name="app" scope="TEST"/u);
});

test('Mark Directory As of a module below the project folder writes the file of that module', async t => {
  const f = project(t, { 'app.iml': iml(roots(src), [sdk, own]), 'web/web.iml': iml(roots(src), [sdk, own]) }), s = structure(t, f), mark = (as, ...parts) => s.run('markDirectory', as, { resourceUri: { scheme: 'file', fsPath: f.at(...parts) } });
  fs.mkdirSync(f.at('web/more'), { recursive: true }); fs.mkdirSync(f.at('web/src'), { recursive: true }); const before = f.read('app.iml');
  assert.deepEqual(folderRole(s.snapshot().projects, f.at('web/more')), { role: 'plain', marks: true, kinds: true });
  await mark('testResource', 'web', 'more'); assert.match(f.read('web/web.iml'), /<sourceFolder url="file:\/\/\$MODULE_DIR\$\/more" type="java-test-resource" \/>/u); assert.equal(f.read('app.iml'), before);
  assert.equal(folderRole(s.snapshot().projects, f.at('web/more')).role, 'testResource');
  await mark('excluded', 'web', 'src'); assert.equal(folderRole(s.snapshot().projects, f.at('web/src')).role, 'excluded'); assert.equal(s.synced.length, 2);
});

test('what chosen files are to a library, the source folders of a content root, and the files to choose from', async t => {
  const f = project(t), put = (file, names) => fs.writeFileSync(f.at(file), zipArchive(Object.fromEntries(names.map(name => [name, 'x']))));
  put('lib/alpha.jar', ['META-INF/MANIFEST.MF', 'greet/Hello.class']); put('lib/beta-sources.jar', ['greet/Hello.java']); put('lib/gamma.jar', ['element-list', 'index.html']);
  fs.writeFileSync(f.at('tmp/note.txt'), 'x');
  assert.deepEqual((await rootKinds(['lib/alpha.jar', 'lib/beta-sources.jar', 'lib/gamma.jar', 'lib', 'tmp'].map(name => f.at(name)))).map(item => item.kind), ['classes', 'sources', 'javadoc', 'jars', undefined]);
  await assert.rejects(rootKinds([f.at('nothing.jar')]), /is not there/u);
  fs.mkdirSync(f.at('extra/com/shop'), { recursive: true }); fs.writeFileSync(f.at('extra/com/shop/Extra.java'), 'package com.shop;\nclass Extra {}\n');
  assert.deepEqual(sourceFoldersIn(f.at('extra')), [{ path: f.at('extra'), kind: 'source' }]);
  assert.deepEqual(filesIn({ directory: f.at('lib'), files: true }).map(item => item.name), ['alpha.jar', 'beta-sources.jar', 'beta.jar', 'gamma.jar']);
  assert.deepEqual(filesIn({ directory: f.root }).map(item => [item.name, item.folder]).slice(0, 2), [['.idea', true], ['extra', true]]); assert.equal(filesIn({})[0].folder, true);
  // A folder with thousands of others in it, as the one for temporary files, shows all of them.
  for (let index = 0; index < 2100; index++) fs.mkdirSync(f.at('tmp', `d${index}`)); assert.equal(filesIn({ directory: f.at('tmp') }).length, 2100);
  assert.equal(readLibraries(f.root)[0].name, 'alpha');
});
