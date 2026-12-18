'use strict';

// The commands behind the New Module window (src/java/new-module-vscode.js): the parents it offers, the folder it starts in, the project
// JDK, Create with an open parent file, and the reading of the new module by the Java engine afterwards.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { COMMANDS, gradleRoot, parentsOf, registerNewModule } = require('../src/java/new-module-vscode');

const pom = '<?xml version="1.0"?>\n<project xmlns="http://maven.apache.org/POM/4.0.0">\n  <modelVersion>4.0.0</modelVersion>\n  <groupId>org.shop</groupId>\n  <artifactId>shop</artifactId>\n  <version>1.0</version>\n</project>\n';

async function fixture(t, files) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rb-new-module-ui-')));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'shop'), jdkHome = path.join(root, 'jdk'), suffix = process.platform === 'win32' ? '.exe' : '';
  await fs.mkdir(path.join(jdkHome, 'bin'), { recursive: true });
  for (const name of ['java', 'javac']) await fs.writeFile(path.join(jdkHome, 'bin', name + suffix), 'stand-in');
  await fs.writeFile(path.join(jdkHome, 'release'), 'IMPLEMENTOR="Oracle Corporation"\nJAVA_VERSION="21.0.4"\n');
  for (const [file, text] of Object.entries(files)) { await fs.mkdir(path.dirname(path.join(project, file)), { recursive: true }); await fs.writeFile(path.join(project, file), text); }
  return { root, project, jdkHome };
}

function host(project, { jdks = [], projects = [], sdk = '', resync, trusted = true, open } = {}) {
  const commands = new Map(), events = { warnings: [], refresh: 0, progress: [], edits: [], resync: [] };
  const vscode = {
    commands: { registerCommand(id, run) { commands.set(id, run); return { dispose() { commands.delete(id); } }; } },
    Uri: { file: fsPath => ({ scheme: 'file', fsPath }) }, ProgressLocation: { Window: 10 },
    WorkspaceEdit: class { replace(uri, range, text) { events.edits.push([uri.fsPath, text]); } }, Range: class {},
    workspace: { isTrusted: trusted, workspaceFolders: [{ uri: { scheme: 'file', fsPath: project } }], textDocuments: open ? [open] : [], getConfiguration: () => ({ get: (name, usual) => usual }),
      applyEdit: async () => true },
    window: { showWarningMessage: async message => { events.warnings.push(message); }, withProgress: async (options, run) => { events.progress.push(options.title); return run({}, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }); } },
  };
  const state = new Map(), context = { globalState: { get: name => state.get(name), update: async (name, value) => { state.set(name, value); } } };
  const workbench = { getSnapshot: () => ({ projects }), projectSdk: () => sdk, resyncProject: async input => { events.resync.push(input); return resync ? resync(input) : { projects: [] }; } };
  const made = registerNewModule(vscode, { context, getJavaWorkbench: () => workbench, refreshProjectTree: () => { events.refresh++; }, discoverJdks: () => jdks });
  return { run: async (id, ...args) => commands.get(id)(...args), events, dispose: () => made.dispose() };
}

test('the parents are the Maven projects and the projects of a Gradle build; the build file is enough before the engine answers', async t => {
  const { project } = await fixture(t, { 'pom.xml': pom, 'api/pom.xml': pom, 'tools/settings.gradle.kts': '', 'tools/app/build.gradle.kts': '', 'plain/src/A.java': '' });
  assert.equal(gradleRoot(path.join(project, 'tools', 'app'), project), path.join(project, 'tools'));
  assert.equal(gradleRoot(path.join(project, 'plain'), project), undefined);
  const projects = [{ root: path.join(project, 'api'), tool: 'maven', name: 'api' }, { root: path.join(project, 'tools', 'app'), tool: 'gradle', name: 'app' }, { root: path.join(project, 'plain'), tool: 'eclipse', name: 'plain' }];
  assert.deepEqual(parentsOf(projects, project), [{ id: project, tool: 'maven', name: 'shop' }, { id: path.join(project, 'api'), tool: 'maven', name: 'api' }, { id: path.join(project, 'tools', 'app'), tool: 'gradle', name: 'app' }]);
});

test('start begins under the folder that was chosen in the project tree, with the project JDK first', async t => {
  const { project, jdkHome } = await fixture(t, { 'pom.xml': pom, 'api/pom.xml': pom });
  const projects = [{ root: project, tool: 'maven', name: 'shop' }, { root: path.join(project, 'api'), tool: 'maven', name: 'api' }];
  const other = { path: path.dirname(jdkHome), version: '17.0.2', major: 17 }, { run, dispose } = host(project, { projects, sdk: jdkHome, jdks: [other, { path: jdkHome, version: '21.0.4', major: 21 }] }); t.after(dispose);
  const facts = await run(COMMANDS.start, path.join(project, 'api', 'src'));
  assert.deepEqual([facts.root, facts.parent, facts.under, facts.buildSystem], [project, path.join(project, 'api'), path.join(project, 'api'), 'maven']);
  assert.deepEqual(facts.parents.map(item => item.name), ['shop', 'api']);
  assert.equal(facts.projectJdk, jdkHome);
  const none = host(project, { projects, jdks: [{ path: jdkHome, version: '21.0.4', major: 21 }] }); t.after(none.dispose);
  assert.equal((await none.run(COMMANDS.start)).projectJdk, undefined, 'a project without a JDK shows <No SDK>');
  assert.deepEqual(facts.jdks.map(item => item.name), ['17', '21']);
  assert.deepEqual(await run(COMMANDS.start, path.join(os.tmpdir(), 'elsewhere')).then(value => [value.parent, value.under]), [project, project]);
  if (process.platform === 'win32') {
    const small = host(project.replace(/^[A-Z]:/u, drive => drive.toLowerCase()), { projects }); t.after(small.dispose);
    assert.equal((await small.run(COMMANDS.start)).root, project, 'the drive is named in capitals');
  }
});

test('Create puts a Maven module under its parent, then the engine reads the parent again', async t => {
  const { project, jdkHome } = await fixture(t, { 'pom.xml': pom });
  const { run, events, dispose } = host(project, { resync: () => ({ projects: [{ root: path.join(project, 'core') }] }) }); t.after(dispose);
  const made = await run(COMMANDS.create, { kind: 'java', name: 'core', parent: project, under: project, buildSystem: 'maven', jdkHome, sdk: '21', groupId: 'org.shop', artifactId: 'core', addSampleCode: false });
  assert.equal(made.status, 'created');
  assert.match(await fs.readFile(path.join(project, 'pom.xml'), 'utf8'), /<module>core<\/module>/u);
  await new Promise(done => setTimeout(done, 50));
  assert.equal(events.resync.length, 1); assert.equal(events.resync[0].configurationFile, path.join(project, 'pom.xml')); assert.equal(events.resync[0].expectedModel, 'maven');
  assert.deepEqual(events.progress, ['Reading the module core']); assert.equal(events.refresh, 2); assert.deepEqual(events.warnings, []);
});

test('an IntelliJ module gets the two files the engine reads, and a module the engine doesn\'t list is said in a warning', async t => {
  const { project, jdkHome } = await fixture(t, { 'shop.iml': '<module type="JAVA_MODULE" version="4"><component name="NewModuleRootManager"><content url="file://$MODULE_DIR$"><sourceFolder url="file://$MODULE_DIR$/src" isTestSource="false" /></content><orderEntry type="inheritedJdk" /></component></module>', 'src/A.java': 'class A {}' });
  const { run, events, dispose } = host(project); t.after(dispose);
  const made = await run(COMMANDS.create, { kind: 'java', name: 'core', parent: project, buildSystem: 'intellij', jdkHome, sdk: '21', addSampleCode: true });
  assert.equal(made.status, 'created');
  for (const file of ['.project', '.classpath']) await fs.access(path.join(project, 'core', file));
  await fs.access(path.join(project, '.classpath'));
  await new Promise(done => setTimeout(done, 50));
  assert.deepEqual(events.warnings, ['The module core was created, but the Java engine could not read it. It is not among the projects the engine lists.']);
});

test('an open parent file is changed in the editor so that Undo works; an unsaved one stops Create', async t => {
  const { project, jdkHome } = await fixture(t, { 'pom.xml': pom }), file = path.join(project, 'pom.xml');
  let saved = 0; const open = { uri: { scheme: 'file', fsPath: file }, isDirty: false, getText: () => pom, positionAt: at => at, save: async () => { saved++; return true; } };
  const ask = { kind: 'java', name: 'core', parent: project, under: project, buildSystem: 'maven', jdkHome, sdk: '21', groupId: 'org.shop', artifactId: 'core', addSampleCode: false };
  const first = host(project, { open }); t.after(first.dispose);
  assert.equal((await first.run(COMMANDS.create, ask)).status, 'created');
  assert.equal(first.events.edits.length, 1); assert.match(first.events.edits[0][1], /<module>core<\/module>/u); assert.equal(saved, 1);
  assert.equal(await fs.readFile(file, 'utf8'), pom, 'the editor writes the file, not the extension');
  const second = host(project, { open: { ...open, isDirty: true } }); t.after(second.dispose);
  const refused = await second.run(COMMANDS.create, { ...ask, name: 'api', artifactId: 'api' });
  assert.deepEqual([refused.status, refused.code, refused.message], ['failed', 'parent-changed', 'Save pom.xml first.']);
  await assert.rejects(fs.stat(path.join(project, 'api')), { code: 'ENOENT' });
});

test('an untrusted project gets no module', async t => {
  const { project, jdkHome } = await fixture(t, { 'pom.xml': pom }), { run, dispose } = host(project, { trusted: false }); t.after(dispose);
  assert.deepEqual(await run(COMMANDS.create, { kind: 'java', name: 'core', parent: project, buildSystem: 'maven', jdkHome }), { status: 'failed', code: 'trust', message: 'Trust this project before adding a module.' });
});
