'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { registerProjectStructure, libraryLabel, publicProject } = require('../src/java/project-structure-vscode');
const { createSdkTable, sdkContents } = require('../src/java/project-sdks');
const { reviewImlModule, readRecordedModules, recordImlModule } = require('../src/java/existing-iml-module');

function fixture(tool = 'java') {
  const workspace = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-project-structure-')));
  const projectRoot = path.join(workspace, 'project');
  const source = path.join(projectRoot, 'src');
  const additional = path.join(projectRoot, 'generated');
  fs.mkdirSync(source, { recursive: true }); fs.mkdirSync(additional);
  if (tool === 'maven') fs.writeFileSync(path.join(projectRoot, 'pom.xml'), '<project/>');
  const uri = pathToFileURL(projectRoot).href, commands = new Map(), requests = [];
  const extraProjects = [];
  const paths = [source];
  const project = () => ({ id: 'project-1', uri, root: projectRoot, name: 'project', tool,
    buildOnly: false, natures: [], buildFingerprint: 'unchanged', jdk: 'C:\\jdk', compliance: level,
    sourceRoots: paths.map(root => ({ path: root, name: path.relative(projectRoot, root), scope: 'main',
      generated: false, unavailable: false })), outputRoots: [{ path: path.join(projectRoot, 'bin') }], libraries: [],
    ...fs.existsSync(path.join(projectRoot, 'project.iml')) ? { moduleFile: path.join(projectRoot, 'project.iml') } : {} });
  const snapshot = () => ({ projects: [project(), ...extraProjects] });
  let level = '17';
  const java = { async requestWorkspaceCommand(name, args) {
    if (name === 'java.project.getClasspaths') return { classpaths: [], modulepaths: [] };
    requests.push([name, args]);
    if (name === 'java.project.updateSettings') { level = args[1]['org.eclipse.jdt.core.compiler.compliance']; return { status: true }; }
    if (name === 'java.project.getSettings') return {
      'org.eclipse.jdt.ls.core.sourcePaths': [...paths], 'org.eclipse.jdt.ls.core.natureIds': []
    };
    if (name === 'java.project.addToSourcePath') paths.push(fileURLToPath(args[0]));
    else if (name === 'java.project.removeFromSourcePath') paths.splice(paths.findIndex(root => root === fileURLToPath(args[0])), 1);
    return { status: true };
  } };
  const vscode = { workspace: { isTrusted: true }, Uri: { file: fsPath => ({ fsPath }) },
    window: { async showOpenDialog() { return [{ fsPath: additional }]; } },
    commands: { registerCommand(name, handler) { commands.set(name, handler); return { dispose() { commands.delete(name); } }; } } };
  const stored = new Map(), state = { get: key => stored.get(key), update: async (key, value) => { stored.set(key, value); } };
  const registration = registerProjectStructure(vscode, { getSnapshot: snapshot, refresh: snapshot,
    workspaceRoots: () => [workspace], java, state });
  return { workspace, projectRoot, source, additional, uri, paths, extraProjects, commands, requests, vscode, java,
    registration, run: (name, arg) => commands.get('rocketbrain.java.projectStructure.' + name)(arg) };
}

test('Project Structure stages a general Java Sources Root and applies only after review', async t => {
  const f = fixture(); t.after(() => fs.rmSync(f.workspace, { recursive: true, force: true }));
  const opened = await f.run('open');
  assert.equal(opened.projects[0].jdk, 'C:\\jdk');
  assert.equal(opened.projects[0].languageLevel, '17');
  assert.equal(opened.projects[0].editableSources, true);
  assert.deepEqual(await f.run('folders', { projectUri: f.uri, directory: f.projectRoot }),
    [{ name: 'generated', path: f.additional, folders: false }, { name: 'src', path: f.source, folders: false }]);
  await assert.rejects(() => f.run('folders', { projectUri: f.uri, directory: f.workspace }), /inside this Java module/);
  assert.equal(f.requests.length, 0, 'opening and looking around do not change the Java engine');
  const change = { uri: f.uri, revision: opened.projects[0].revision, add: [f.additional], level: '21' };
  const applied = await f.run('save', { modules: [change], languageLevel: '8', ownLevels: { [f.uri]: '21' } });
  assert.equal(applied.status, 'applied');
  assert.deepEqual(applied.model.projects[0].sourceRoots.map(root => [root.name, root.kind]), [['src', 'source'], ['generated', 'source']]);
  assert.equal(applied.model.projects[0].languageLevel, '21');
  assert.equal(applied.model.projects[0].ownLevel, true);
  assert.equal(applied.model.languageLevel, '8');
  assert.equal(f.requests.filter(([name]) => name === 'java.project.addToSourcePath').length, 1);
  // Back to the project's level: 1.8 is how the engine writes Java 8.
  const back = await f.run('save', { modules: [{ uri: f.uri, revision: applied.model.projects[0].revision, remove: [f.additional], level: '8' }], ownLevels: { [f.uri]: null } });
  assert.deepEqual([back.model.projects[0].languageLevel, back.model.projects[0].ownLevel, back.model.projects[0].sourceRoots.length], ['8', false, 1]);
  assert.equal(f.requests.filter(([name]) => name === 'java.project.updateSettings').at(-1)[1][1]['org.eclipse.jdt.core.compiler.source'], '1.8');
  await assert.rejects(() => f.run('save', { modules: [{ uri: f.uri, revision: back.model.projects[0].revision, level: '3' }] }), /from the list/);
  f.registration.dispose();
  assert.equal(f.commands.size, 0);
});

test('Mark Directory As of the Project view makes a folder of a general module a Sources Root and unmarks it', async t => {
  const f = fixture(); t.after(() => fs.rmSync(f.workspace, { recursive: true, force: true }));
  const errors = []; f.vscode.window.showErrorMessage = async message => { errors.push(message); };
  const mark = (as, fsPath) => f.commands.get('rocketbrain.java.markDirectory')(as, { resourceUri: { scheme: 'file', fsPath } });
  assert.deepEqual(await mark('source', f.additional), { status: 'marked', directory: f.additional });
  assert.deepEqual(f.paths, [f.source, f.additional]);
  assert.deepEqual(f.requests.filter(([name]) => /SourcePath$/.test(name)).map(([name]) => name), ['java.project.addToSourcePath']);
  assert.deepEqual(await mark('unmarkSource', f.additional), { status: 'marked', directory: f.additional });
  assert.deepEqual(f.paths, [f.source]);
  // A row of the menu that no longer fits the folder, or a folder outside the modules, changes nothing.
  assert.equal(await mark('source', f.source), undefined);
  assert.equal(await mark('unmarkSource', f.additional), undefined);
  assert.equal(await mark('excluded', f.additional), undefined);
  assert.deepEqual(errors, ['The directory changed. Open the menu again.', 'The directory changed. Open the menu again.', 'Choose how to mark the directory.']);
  assert.equal(f.requests.filter(([name]) => /SourcePath$/.test(name)).length, 2);
  f.registration.dispose();
});

test('Mark Directory As writes the module file of a module that has one', async t => {
  const f = fixture(); t.after(() => fs.rmSync(f.workspace, { recursive: true, force: true }));
  const file = path.join(f.projectRoot, 'project.iml'), text = '<?xml version="1.0" encoding="UTF-8"?>\n<module type="JAVA_MODULE" version="4">\n  <component name="NewModuleRootManager" inherit-compiler-output="true">\n    <exclude-output />\n    <content url="file://$MODULE_DIR$">\n      <sourceFolder url="file://$MODULE_DIR$/src" isTestSource="false" />\n    </content>\n    <orderEntry type="inheritedJdk" />\n  </component>\n</module>\n';
  fs.writeFileSync(file, text);
  const mark = (as, fsPath) => f.commands.get('rocketbrain.java.markDirectory')(as, { resourceUri: { scheme: 'file', fsPath } });
  assert.deepEqual(await mark('source', f.additional), { status: 'marked', directory: f.additional });
  assert.equal(fs.readFileSync(file, 'utf8'), text.replace('    </content>', '      <sourceFolder url="file://$MODULE_DIR$/generated" isTestSource="false" />\n    </content>'));
  assert.deepEqual(await mark('unmarkSource', f.additional), { status: 'marked', directory: f.additional });
  assert.equal(fs.readFileSync(file, 'utf8'), text);
  f.registration.dispose();
});

test('Open Module Settings opens Project Structure at the module of its folder or of a root of it; F4 on another folder does nothing', async t => {
  const f = fixture(); t.after(() => fs.rmSync(f.workspace, { recursive: true, force: true }));
  const errors = [], calls = []; f.vscode.window.showErrorMessage = async message => { errors.push(message); };
  f.vscode.commands.executeCommand = async (...args) => { calls.push(args); };
  const open = (fsPath, quiet) => f.commands.get('rocketbrain.java.openModuleSettings')({ resourceUri: { scheme: 'file', fsPath } }, quiet);
  const opened = { status: 'opened', module: f.uri }, dialog = ['rocketbrain.desktop.projectStructureDialog', { section: 'modules', module: f.uri }];
  assert.deepEqual(await open(f.projectRoot), opened);
  assert.deepEqual(await open(f.source), opened);
  assert.deepEqual(calls, [dialog, dialog]);
  assert.equal(await open(f.additional, true), undefined);
  fs.mkdirSync(path.join(f.workspace, 'elsewhere'));
  assert.equal(await open(path.join(f.workspace, 'elsewhere'), true), undefined);
  assert.deepEqual(errors, []);
  assert.equal(await open(f.additional), undefined);
  assert.deepEqual(errors, ['Choose the folder of a module or a root of it.']);
  assert.equal(calls.length, 2);
  f.registration.dispose();
});

test('Mark Directory As leaves the source roots of a Maven module to its build', async t => {
  const f = fixture('maven'); t.after(() => fs.rmSync(f.workspace, { recursive: true, force: true }));
  const errors = []; f.vscode.window.showErrorMessage = async message => { errors.push(message); };
  assert.equal(await f.commands.get('rocketbrain.java.markDirectory')('source', { resourceUri: { scheme: 'file', fsPath: f.additional } }), undefined);
  assert.deepEqual(errors, ['The source roots of this module come from its build. Change them in the build files.']);
  assert.equal(f.requests.length, 0);
  f.registration.dispose();
});

test('Project Structure reopens recorded .iml descriptors without presenting them as JDT modules', async t => {
  const f = fixture(); t.after(() => fs.rmSync(f.workspace, { recursive: true, force: true }));
  const module = path.join(f.workspace, 'external-module');
  fs.mkdirSync(path.join(module, 'src'), { recursive: true });
  const file = path.join(module, 'external-module.iml');
  fs.writeFileSync(file, '<module type="JAVA_MODULE"><component name="NewModuleRootManager">' +
    '<content url="file://$MODULE_DIR$"><sourceFolder url="file://$MODULE_DIR$/src"/>' +
    '</content></component></module>');
  recordImlModule({ root: f.projectRoot, name: 'project' }, reviewImlModule(file),
    readRecordedModules(f.projectRoot).revision, [{ root: f.projectRoot, name: 'project' }]);
  const opened = await f.run('open');
  assert.equal(opened.projects.length, 1);
  assert.deepEqual(opened.projects[0].recordedModules.map(row => [row.name, row.state]),
    [['external-module', 'descriptor-current']]);
  assert.equal(opened.projects[0].recordedModules[0].indexedByJavaEngine, false);
  assert.equal(opened.projects[0].recordedModules[0].file, file);
  f.extraProjects.push({ id: 'module', uri: pathToFileURL(module).href, root: module,
    name: 'external-module', tool: 'eclipse', natures: ['org.eclipse.jdt.core.javanature'],
    sourceRoots: [{ path: path.join(module, 'src'), unavailable: false }], libraries: [] });
  const reopened = await f.run('open');
  assert.equal(reopened.projects[0].recordedModules[0].indexedByJavaEngine, true);
  assert.equal(reopened.projects.length, 2);
  f.registration.dispose();
});

test('Project Structure rejects stale and build-managed edits before Java mutation', async t => {
  const f = fixture(); t.after(() => fs.rmSync(f.workspace, { recursive: true, force: true }));
  const opened = await f.run('open');
  f.paths.push(f.additional);
  await assert.rejects(() => f.run('save', { modules: [{ uri: f.uri, revision: opened.projects[0].revision, remove: [f.source] }] }), /model changed/);
  assert.equal(f.requests.length, 0);
  f.registration.dispose();
  const managed = fixture('maven'); t.after(() => fs.rmSync(managed.workspace, { recursive: true, force: true }));
  const review = await managed.run('open');
  assert.equal(review.projects[0].editableSources, false);
  await assert.rejects(() => managed.run('save', { modules: [{ uri: managed.uri, revision: review.projects[0].revision, level: '21' }] }), /model changed/);
  assert.equal(managed.requests.length, 0);
  managed.registration.dispose();
});

test('Project Structure rejects a live JDT source-path mismatch without mutation', async t => {
  const f = fixture(); t.after(() => fs.rmSync(f.workspace, { recursive: true, force: true }));
  const review = await f.run('open');
  f.java.requestWorkspaceCommand = async (name, args) => {
    f.requests.push([name, args]);
    if (name === 'java.project.getSettings') return {
      'org.eclipse.jdt.ls.core.sourcePaths': [f.source, f.additional],
      'org.eclipse.jdt.ls.core.natureIds': []
    };
    throw Error('No mutation should be sent to JDT.');
  };
  await assert.rejects(() => f.run('save', { modules: [{ uri: f.uri, revision: review.projects[0].revision, add: [f.additional] }] }), /changed in the Java engine/);
  assert.deepEqual(f.requests.map(([name]) => name), ['java.project.getSettings']);
  f.registration.dispose();
});

test('Project Structure reads committed Spring support from created source-project metadata', async t => {
  const f = fixture(); t.after(() => fs.rmSync(f.workspace, { recursive: true, force: true }));
  const metadata = path.join(f.projectRoot, '.rocketbrain', 'project.json');
  fs.mkdirSync(path.dirname(metadata));
  fs.writeFileSync(metadata, JSON.stringify({ name: 'Named differently', modules: [{ root: '.', name: 'project' }],
    frameworks: ['spring'], frameworkFiles: [{ relative: 'src/Config.java', kind: 'spring-configuration-java' }],
    frameworkScanIncomplete: false }));
  const opened = await f.run('open');
  assert.deepEqual(opened.projects[0].facets, [{ id: 'spring', name: 'Spring',
    files: [{ relative: 'src/Config.java', kind: 'spring-configuration-java' }],
    scanIncomplete: false }]);
  fs.writeFileSync(metadata, JSON.stringify({ modules: [{ root: '.', name: 'project' }],
    frameworks: ['spring'], frameworkFiles: [{ relative: '../outside.xml', kind: 'spring-beans-xml' }] }));
  assert.deepEqual((await f.run('open')).projects[0].facets, []);
  fs.unlinkSync(metadata);
  fs.writeFileSync(path.join(f.projectRoot, 'Standalone.rbproject'), JSON.stringify({
    modules: [{ root: '.', name: 'project' }], frameworks: ['spring'],
    frameworkFiles: [{ relative: 'src/context.xml', kind: 'spring-beans-xml' }]
  }));
  assert.deepEqual((await f.run('open')).projects[0].facets[0].files,
    [{ relative: 'src/context.xml', kind: 'spring-beans-xml' }]);
  f.registration.dispose();
});

test('Project Structure registers artifact save, list, main-class browse and build commands', async t => {
  const f = fixture(); t.after(() => fs.rmSync(f.workspace, { recursive: true, force: true }));
  const opened = await f.run('open');
  assert.deepEqual(opened.projects[0].artifacts, []);
  const artifact = name => ({ projectUri: f.uri, artifactRevision: opened.projects[0].artifactRevision,
    artifact: { name, jarName: 'module.jar', moduleUri: f.uri, mainClass: '', libraryMode: 'extract', includeTests: false, manifestDirectory: f.projectRoot, outputDirectory: '' } });
  const created = await f.run('save', { artifacts: [artifact('module:jar'), artifact('module:jar2')] });
  assert.equal(created.status, 'applied');
  assert.deepEqual((await f.run('open')).projects[0].artifacts.map(item => item.name), ['module:jar', 'module:jar2']);
  await f.run('save', { removedArtifacts: [{ projectUri: f.uri, id: created.artifacts[1].id }] });
  assert.deepEqual((await f.run('open')).projects[0].artifacts.map(item => item.name), ['module:jar']);
  assert.ok(f.commands.has('rocketbrain.java.projectStructure.mainClasses'));
  await assert.rejects(() => f.run('buildArtifact', { projectUri: f.uri, artifactId: created.artifacts[0].id }),
    /compiled output directory is missing/);
  f.registration.dispose();
  assert.equal(f.commands.size, 0);
});

test('libraries carry the name of their build tool and the scope the two classpaths give them', t => {
  const f = fixture('maven'); t.after(() => { f.registration.dispose(); fs.rmSync(f.workspace, { recursive: true, force: true }); });
  assert.equal(libraryLabel('C:\\home\\.m2\\repository\\org\\slf4j\\slf4j-api\\2.0.16\\slf4j-api-2.0.16.jar'), 'Maven: org.slf4j:slf4j-api:2.0.16');
  assert.equal(libraryLabel('C:\\g\\caches\\modules-2\\files-2.1\\org.slf4j\\slf4j-api\\2.0.16\\abc\\slf4j-api-2.0.16.jar'), 'Gradle: org.slf4j:slf4j-api:2.0.16');
  assert.equal(libraryLabel('C:\\work\\lib\\tools.jar'), 'tools.jar');
  const root = f.projectRoot, target = path.join(root, 'target'), tools = path.join(root, 'lib', 'tools.jar'), checks = path.join(root, 'lib', 'checks.jar');
  const project = { id: 'one', uri: f.uri, root, name: 'project', tool: 'maven', natures: [], compliance: '1.8',
    sourceRoots: [['src', 'main', 'java', 'main'], ['src', 'main', 'resources', 'main'], ['src', 'test', 'resources', 'test'], ['src', 'test', 'java', 'test']]
      .map(parts => ({ path: path.join(root, ...parts.slice(0, 3)), scope: parts[3] })),
    outputRoots: [{ path: path.join(target, 'classes'), scopes: ['main'] }, { path: path.join(target, 'test-classes'), scopes: ['test'] }],
    libraries: [{ path: path.join(target, 'classes') }, { path: tools }, { path: path.join(f.workspace, 'web', 'bin'), projectDependency: { id: 'two', name: 'web' } }] };
  const shown = publicProject(project, [f.workspace], [], { testClasspath: [path.join(target, 'test-classes'), tools, checks] });
  assert.deepEqual(shown.libraries.map(item => [item.name, item.scope, item.module ?? '']), [['tools.jar', 'Compile', ''], ['web', 'Compile', 'two'], ['checks.jar', 'Test', '']]);
  assert.deepEqual(shown.sourceRoots.map(item => item.kind), ['source', 'resource', 'testResource', 'test']);
  assert.deepEqual([shown.excluded, shown.languageLevel], [[target], '8']);
});

test('the SDK list holds found, added and not removed JDKs, and the tabs list what a JDK contains', async t => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-sdk-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = name => { const folder = path.join(root, name); fs.mkdirSync(path.join(folder, 'lib'), { recursive: true }); return folder; };
  const found = home('found'), other = home('other'), stored = new Map();
  const table = createSdkTable({ get: key => stored.get(key), update: async (key, value) => { stored.set(key, value); } },
    { discover: () => [{ path: found }], inspect: value => { if (!fs.existsSync(value)) throw Error('gone'); return { path: value }; } });
  const list = () => table.list().map(item => path.basename(item.path));
  assert.deepEqual(list(), ['found']);
  await table.update({ added: [other], removed: [] }); assert.deepEqual(list(), ['found', 'other']);
  await table.update({ removed: [found, other] }); assert.deepEqual(list(), []);
  await table.update({ added: [found] }); assert.deepEqual(list(), ['found']);
  await table.update({ added: [other] }); fs.rmSync(other, { recursive: true }); assert.deepEqual(list(), ['found']);
  fs.writeFileSync(path.join(found, 'release'), 'JAVA_VERSION="20.0.2"\nMODULES="java.sql java.base"\n');
  assert.deepEqual(sdkContents(found, '20.0.2'), { classpath: [found + '!' + path.sep + 'java.base', found + '!' + path.sep + 'java.sql'], sourcepath: [] });
  fs.writeFileSync(path.join(found, 'lib', 'src.zip'), '');
  assert.equal(sdkContents(found, '20.0.2').sourcepath[0], path.join(found, 'lib', 'src.zip') + '!' + path.sep + 'java.base');
  fs.mkdirSync(path.join(found, 'jre', 'lib'), { recursive: true }); fs.writeFileSync(path.join(found, 'jre', 'lib', 'rt.jar'), '');
  assert.deepEqual(sdkContents(found, '1.8.0_402'), { classpath: [path.join(found, 'jre', 'lib', 'rt.jar')], sourcepath: [] });
});
