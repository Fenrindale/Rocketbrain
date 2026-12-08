'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { registerProjectStructure } = require('../src/java/project-structure-vscode');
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
    buildOnly: false, natures: [], buildFingerprint: 'unchanged', jdk: 'C:\\jdk', compliance: '17',
    sourceRoots: paths.map(root => ({ path: root, name: path.relative(projectRoot, root), scope: 'main',
      generated: false, unavailable: false })), outputRoots: [{ path: path.join(projectRoot, 'bin') }], libraries: [] });
  const snapshot = () => ({ projects: [project(), ...extraProjects] });
  const java = { async requestWorkspaceCommand(name, args) {
    requests.push([name, args]);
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
  const registration = registerProjectStructure(vscode, { getSnapshot: snapshot, refresh: snapshot,
    workspaceRoots: () => [workspace], java });
  return { workspace, projectRoot, source, additional, uri, paths, extraProjects, commands, requests, vscode, java,
    registration, run: (name, arg) => commands.get('rocketbrain.java.projectStructure.' + name)(arg) };
}

test('Project Structure stages a general Java Sources Root and applies only after review', async t => {
  const f = fixture(); t.after(() => fs.rmSync(f.workspace, { recursive: true, force: true }));
  const opened = await f.run('open');
  assert.equal(opened.projects[0].jdk, 'C:\\jdk');
  assert.equal(opened.projects[0].languageLevel, '17');
  assert.equal(opened.projects[0].editableSources, true);
  const selected = await f.run('pickSourceRoot', { projectUri: f.uri, revision: opened.projects[0].revision });
  assert.equal(selected.directory, f.additional);
  assert.equal(f.requests.length, 0, 'selection and Cancel do not change the Java engine');
  const applied = await f.run('apply', { projectUri: f.uri, revision: opened.projects[0].revision,
    action: 'add', directory: selected.directory });
  assert.equal(applied.status, 'applied');
  assert.equal(applied.model.projects[0].sourceRoots.length, 2);
  assert.equal(f.requests.filter(([name]) => name === 'java.project.addToSourcePath').length, 1);
  f.registration.dispose();
  assert.equal(f.commands.size, 0);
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
  await assert.rejects(() => f.run('apply', { projectUri: f.uri, revision: opened.projects[0].revision,
    action: 'remove', directory: f.source }), /model changed/);
  assert.equal(f.requests.length, 0);
  f.registration.dispose();
  const managed = fixture('maven'); t.after(() => fs.rmSync(managed.workspace, { recursive: true, force: true }));
  const review = await managed.run('open');
  assert.equal(review.projects[0].editableSources, false);
  await assert.rejects(() => managed.run('pickSourceRoot', { projectUri: managed.uri,
    revision: review.projects[0].revision }), /managed by a build tool/);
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
  await assert.rejects(() => f.run('apply', { projectUri: f.uri, revision: review.projects[0].revision,
    action: 'add', directory: f.additional }), /changed in the Java engine/);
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
  const created = await f.run('saveArtifact', { projectUri: f.uri,
    modelRevision: opened.projects[0].revision, artifactRevision: opened.projects[0].artifactRevision,
    artifact: { name: 'module', moduleUri: f.uri, mainClass: '', libraryMode: 'copy', includeTests: false,
      manifestDirectory: f.projectRoot, outputDirectory: path.join(f.projectRoot, 'out', 'artifacts', 'module') } });
  assert.equal(created.status, 'applied');
  assert.equal((await f.run('open')).projects[0].artifacts[0].name, 'module');
  assert.ok(f.commands.has('rocketbrain.java.projectStructure.mainClasses'));
  await assert.rejects(() => f.run('buildArtifact', { projectUri: f.uri, artifactId: created.artifact.id }),
    /compiled output directory is missing/);
  f.registration.dispose();
  assert.equal(f.commands.size, 0);
});
