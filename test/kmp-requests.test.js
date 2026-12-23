'use strict';

// Go to declaration between the expect and actual declarations of a Kotlin Multiplatform project after its build, as the editor asks for it
// (src/java/kmp-vscode.js). Only Gradle is a stand-in: it names the modules and builds nothing.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { countReads } = require('./helpers/counted-reads');
const { registerKmpWorkbench } = require('../src/java/kmp-vscode');

const FIXTURE = path.join(__dirname, 'fixtures', 'java', 'kotlin-multiplatform');
const COMMON = 'src/commonMain/kotlin/kmpfixture/Platform.kt', EXPECTED = { line: 3, character: 12 };
const uriOf = file => ({ scheme: 'file', authority: '', query: '', fragment: '', fsPath: file, toString: () => pathToFileURL(file).href });
const nothing = () => ({ dispose() {} });

async function compiled(t) {
  const area = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-kmp-asked-'))), root = path.join(area, 'shop'), jdk = path.join(area, 'jdk'), gradle = path.join(area, 'gradle');
  t.after(() => fs.rmSync(area, { recursive: true, force: true, maxRetries: 5 }));
  const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }, at = name => path.join(root, ...name.split('/'));
  fs.cpSync(FIXTURE, root, { recursive: true });
  put(path.join(jdk, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'), ''); put(path.join(jdk, 'release'), 'JAVA_VERSION="25"\n'); put(path.join(gradle, 'lib', 'gradle-launcher-9.0.jar'), '');
  await delay(60);
  const set = (name, ...dependsOn) => ({ name, directories: [at(`src/${name}/kotlin`)], dependsOn }), target = (name, platform, run) => ({ name, platform, main: ['commonMain', `${name}Main`], compileTask: `:compileKotlin${name}`, testTask: `:${name}Test`, runTask: `:${run}` });
  const model = { format: 'RocketbrainKmpModel1', modules: [{ path: ':', directory: root, sourceSets: [set('commonMain'), set('jsMain', 'commonMain'), set('jvmMain', 'commonMain')], targets: [target('js', 'js', 'jsNodeDevelopmentRun'), target('jvm', 'jvm', 'jvmRun')] }] };
  const ends = new Set(), providers = [], settings = { gradleJavaHome: jdk, gradleHome: gradle }, documents = [];
  const vscode = { Uri: { file: uriOf, parse: value => uriOf(fileURLToPath(value)) }, Range: class { constructor(...at) { this.at = at; } }, Location: class { constructor(uri, range) { Object.assign(this, { uri, range }); } },
    ProcessExecution: class { constructor(command, args) { Object.assign(this, { command, args }); } }, Task: class { constructor(definition, scope, name, source, execution) { Object.assign(this, { definition, execution }); } }, TaskScope: {}, TaskRevealKind: {}, TaskPanelKind: {}, env: {},
    tasks: { onDidEndTask: nothing, onDidEndTaskProcess: run => { ends.add(run); return { dispose: () => ends.delete(run) }; },
      async executeTask(task) { const output = task.execution.args.map(item => /^-D.*=(.*model\.json)$/.exec(item)?.[1]).find(Boolean); if (output) fs.writeFileSync(output, JSON.stringify(model)); const execution = { task, terminate() {} }; setImmediate(() => { for (const run of [...ends]) run({ execution, exitCode: 0 }); }); return execution; } },
    debug: { registerDebugAdapterTrackerFactory: nothing, registerDebugAdapterDescriptorFactory: nothing, onDidStartDebugSession: nothing, onDidTerminateDebugSession: nothing }, commands: { registerCommand: nothing },
    window: { createOutputChannel: () => ({ append() {}, appendLine() {}, show() {}, dispose() {} }) }, languages: { registerDefinitionProvider: (_selector, provider) => { providers.push(provider); return nothing(); } },
    workspace: { isTrusted: true, textDocuments: documents, workspaceFolders: [{ name: 'shop', uri: uriOf(root), index: 0 }], getConfiguration: () => ({ get: name => settings[name] }), getWorkspaceFolder: uri => path.relative(root, uri.fsPath).startsWith('..') ? undefined : vscode.workspace.workspaceFolders[0], onDidChangeWorkspaceFolders: nothing } };
  const service = registerKmpWorkbench(vscode, { getState: () => ({ javaHome: jdk }), start: async () => {} }); t.after(() => service.dispose());
  const options = { projectUri: pathToFileURL(root).href, allowProjectExecution: true }; await service.inspect(options);
  const state = await service.compile({ ...options, modulePath: ':', targetNames: ['js', 'jvm'] }); assert.deepEqual([state.state, state.linkedDeclarations], ['succeeded', 9]);
  let text = fs.readFileSync(at(COMMON), 'utf8');
  const document = { uri: uriOf(at(COMMON)), version: 1, isDirty: false, isClosed: false, getText: () => text, type(next) { text = next; document.version++; document.isDirty = true; } }; documents.push(document);
  return { root, at, put, service, document, /** Ctrl+hover and Ctrl+B. */ ask: async (position = EXPECTED) => (await providers[0].provideDefinition(document, position, { isCancellationRequested: false }))?.map(item => [path.relative(root, item.uri.fsPath).split(path.sep)[1], item.range.at[0]]),
    /** The command, which says why it cannot go there. */ go: (position = EXPECTED) => service.definition({ document, position }).map(item => [item.sourceSet, item.range.at[0]]) };
}
const BOTH = [['jsMain', 3], ['jvmMain', 4]];

test('the other declarations are found again and again without reading a source or a build file', async t => {
  const project = await compiled(t), reads = countReads(t, project.root);
  // Of the build files only the digests are known until the first request.
  assert.deepEqual(await project.ask(), BOTH); assert.deepEqual(reads.files().filter(name => name.endsWith('.kt')), []);
  for (let time = 0; time < 5; time++) assert.deepEqual(await project.ask(), BOTH);
  assert.deepEqual(project.go(), BOTH); assert.deepEqual(reads.files(), []);
  reads.folders(); assert.deepEqual(await project.ask({ line: 0, character: 2 }), []); assert.deepEqual([reads.files(), reads.folders()], [[], []], 'the pointer on another word asks nothing of the disk');
});

test('a request of the editor lets other work go on while the disk is asked', async t => {
  const project = await compiled(t), steps = []; for (let at = 0; at < 60; at++) project.put(project.at(`src/jvmMain/kotlin/more/File${at}.kt`), 'package more\n');
  const asked = project.ask().then(() => steps.push('answer')); setImmediate(() => steps.push('other work')); await asked; assert.deepEqual(steps, ['other work', 'answer']);
});

test('a source or a build file that changed on the disk is seen at once, and is the only one that is read', async t => {
  const project = await compiled(t), reads = countReads(t, project.root); await project.ask();
  for (const name of ['src/jvmMain/kotlin/kmpfixture/' + fs.readdirSync(project.at('src/jvmMain/kotlin/kmpfixture'))[0], 'src/commonMain/kotlin/kmpfixture/Main.kt', 'settings.gradle']) {
    const before = fs.readFileSync(project.at(name)); await delay(60); await project.ask(); reads.files(); fs.appendFileSync(project.at(name), '\n// another\n');
    assert.throws(() => project.go(), /Inspect and build again/, name); assert.equal(await project.ask(), undefined, name);
    await delay(60); assert.equal(await project.ask(), undefined); assert.deepEqual([...new Set(reads.files())], [name]); assert.equal(await project.ask(), undefined); assert.deepEqual(reads.files(), [], 'an old index costs no more than a new one');
    fs.writeFileSync(project.at(name), before); assert.deepEqual(project.go(), BOTH); assert.deepEqual(await project.ask(), BOTH);
  }
});

test('a source, a folder or a build file that came, went or moved is seen at once', async t => {
  const project = await compiled(t), folder = project.at('src/jsMain/kotlin/kmpfixture'), moved = project.at('src/jsMain/kotlin/other');
  for (const name of ['src/jvmMain/kotlin/more/New.kt', 'gradle.properties.kts', 'build.gradle.kts', 'gradle/libs.versions.toml']) {
    const counts = name !== 'gradle.properties.kts'; project.put(project.at(name), 'package more\n');
    if (counts) assert.throws(() => project.go(), /Inspect and build again/, name); assert.deepEqual(await project.ask(), counts ? undefined : BOTH, name); fs.rmSync(project.at(name)); assert.deepEqual(await project.ask(), BOTH, name);
  }
  fs.renameSync(folder, moved); assert.equal(await project.ask(), undefined); fs.renameSync(moved, folder); assert.deepEqual(await project.ask(), BOTH);
  fs.rmSync(folder, { recursive: true }); assert.equal(await project.ask(), undefined); assert.throws(() => project.go(), /Inspect and build again/);
});

test('the text in the editor counts as it is now, also when it changes while the disk is asked', async t => {
  const project = await compiled(t), text = project.document.getText();
  project.document.type(text + '\n'); assert.equal(await project.ask(), undefined); assert.throws(() => project.go(), /Inspect and build again/);
  project.document.type(text.replace(/\r?\n/g, '\r\n')); assert.deepEqual(await project.ask(), BOTH);
  const asked = project.ask(); project.document.type('\n' + text); assert.equal(await asked, undefined);
});
