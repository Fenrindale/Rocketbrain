'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { prepareTestModel, renderTest, publishTest } = require('../src/java/create-test');
const { registerCreateTest, COMMAND } = require('../src/java/create-test-vscode');

const sourceText = 'package demo; public class Worker { public void work() {} public int count(int n) { return n; } }';
const pomText = '<project><modelVersion>4.0.0</modelVersion><groupId>demo</groupId><artifactId>app</artifactId><version>1</version><dependencies><dependency><groupId>org.junit.jupiter</groupId><artifactId>junit-jupiter</artifactId><version>5.11.4</version><scope>test</scope></dependency></dependencies></project>';

async function fixture(t, options = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-create-test-'));
  const root = await fs.realpath(directory);
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const source = path.join(root, 'src/main/java/demo/Worker.java');
  const testRoot = path.join(root, 'src/test/java');
  await fs.mkdir(path.dirname(source), { recursive: true });
  if (!options.noTestRoot) await fs.mkdir(testRoot, { recursive: true });
  await fs.writeFile(source, options.source ?? sourceText);
  const tool = options.tool ?? 'maven';
  const buildName = tool === 'gradle' ? options.buildName ?? 'build.gradle.kts' : 'pom.xml';
  const buildText = tool === 'gradle' ? options.build ??
    'plugins { java }\ndependencies { testImplementation("org.junit.jupiter:junit-jupiter:5.11.4") }\n' :
    options.pom ?? pomText;
  await fs.writeFile(path.join(root, buildName), buildText);
  const projects = [{ root, tool, sourceRoots: [
    { path: path.join(root, 'src/main/java'), scope: 'main' },
    { path: testRoot, scope: 'test' }
  ] }];
  const prepare = (override = {}) => prepareTestModel({
    workspaceRoot: root, sourceFile: source, sourceText: options.source ?? sourceText,
    sourceVersion: 1, projects, ...override
  });
  const current = () => ({ sourceText: options.source ?? sourceText, sourceVersion: 1, projects });
  const selection = (override = {}) => ({ library: 'JUnit 5', className: 'WorkerTest', destinationPackage: 'demo',
    methods: ['work'], setUp: false, tearDown: false, ...override });
  return { root, source, testRoot, projects, buildName, buildText, prepare, current, selection };
}

test('Create Test preview uses only selected methods and writes nothing before explicit apply', async t => {
  const env = await fixture(t);
  const model = await env.prepare();
  assert.deepEqual(model.methods.map(method => method.id), ['work', 'count']);
  const result = renderTest(model, env.selection({ methods: ['count'], setUp: true, tearDown: true }));
  assert.match(result.content, /@BeforeEach/);
  assert.match(result.content, /@AfterEach/);
  assert.match(result.content, /void testCount\(\)/);
  assert.doesNotMatch(result.content, /testWork/);
  await assert.rejects(fs.stat(result.target), { code: 'ENOENT' });
  const published = await publishTest(model, env.selection({ methods: ['count'] }), env.current());
  assert.equal(await fs.readFile(published.target, 'utf8'), published.content);
  assert.equal(await fs.readFile(path.join(env.root, 'pom.xml'), 'utf8'), pomText);
});

test('concurrent creation and later reentry cannot overwrite an existing test', async t => {
  const env = await fixture(t);
  const model = await env.prepare();
  const results = await Promise.allSettled([
    publishTest(model, env.selection(), env.current()),
    publishTest(model, env.selection({ methods: ['count'] }), env.current())
  ]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter(result => result.status === 'rejected').length, 1);
  const target = path.join(env.testRoot, 'demo/WorkerTest.java');
  const content = await fs.readFile(target, 'utf8');
  const again = await env.prepare();
  await assert.rejects(publishTest(again, env.selection(), env.current()), /already exists/i);
  assert.equal(await fs.readFile(target, 'utf8'), content);
});

test('Create Test accepts imported Gradle modules with a direct JUnit 5 dependency and leaves the build untouched', async t => {
  for (const [buildName, build] of [
    ['build.gradle.kts', 'plugins { java }\ndependencies {\n    testImplementation(platform("org.junit:junit-bom:5.11.4"))\n    testImplementation("org.junit.jupiter:junit-jupiter")\n}\n'],
    ['build.gradle', "plugins { id 'java' }\ndependencies {\n    testImplementation 'org.junit.jupiter:junit-jupiter-api:5.11.4'\n}\n"]
  ]) {
    const env = await fixture(t, { tool: 'gradle', buildName, build });
    const model = await env.prepare();
    assert.equal(model.tool, 'gradle');
    assert.equal(model.buildPath, path.join(env.root, buildName));
    const preview = renderTest(model, env.selection({ methods: ['count'], setUp: true }));
    assert.match(preview.content, /@BeforeEach/);
    assert.match(preview.content, /void testCount\(\)/);
    assert.doesNotMatch(preview.content, /testWork/);
    await assert.rejects(fs.stat(preview.target), { code: 'ENOENT' });
    const published = await publishTest(model, env.selection({ methods: ['count'] }), env.current());
    assert.equal(await fs.readFile(published.target, 'utf8'), published.content);
    assert.equal(await fs.readFile(path.join(env.root, buildName), 'utf8'), build);
  }
});

test('Create Test selects an imported TestNG library and creates the chosen class with TestNG fixtures', async t => {
  for (const options of [
    { tool: 'maven', pom: '<project><dependencies><dependency><groupId>org.testng</groupId><artifactId>testng</artifactId><version>7.11.0</version><scope>test</scope></dependency></dependencies></project>' },
    { tool: 'gradle', build: 'plugins { java }\ndependencies { testImplementation("org.testng:testng:7.11.0") }' }
  ]) {
    const env = await fixture(t, options);
    const model = await env.prepare();
    assert.deepEqual(model.testingLibraries, ['TestNG']);
    const choice = env.selection({ library: 'TestNG', className: 'WorkerChecks',
      destinationPackage: 'demo.suite', methods: ['count'], setUp: true, tearDown: true });
    const preview = renderTest(model, choice);
    assert.match(preview.content, /import org\.testng\.annotations\.Test;/);
    assert.match(preview.content, /@BeforeMethod\n    public void setUp/);
    assert.match(preview.content, /@AfterMethod\n    public void tearDown/);
    assert.match(preview.content, /@Test\n    public void testCount/);
    assert.match(preview.content, /class WorkerChecks/);
    assert.match(preview.content, /package demo\.suite;/);
    await assert.rejects(fs.stat(preview.target), { code: 'ENOENT' });
    assert.throws(() => renderTest(model, { ...choice, library: 'JUnit 5' }), /testing library available/i);
    const published = await publishTest(model, choice, env.current());
    assert.equal(published.target, path.join(env.testRoot, 'demo/suite/WorkerChecks.java'));
    assert.equal(await fs.readFile(published.target, 'utf8'), preview.content);
    assert.equal(await fs.readFile(path.join(env.root, env.buildName), 'utf8'), env.buildText);
  }
});

test('Create Test keeps both observed frameworks selectable without changing the reviewed build', async t => {
  const env = await fixture(t, { tool: 'gradle', build: 'dependencies {\n' +
    'testImplementation("org.junit.jupiter:junit-jupiter:5.11.4")\n' +
    'testImplementation("org.testng:testng:7.11.0")\n}' });
  const model = await env.prepare();
  assert.deepEqual(model.testingLibraries, ['JUnit 5', 'TestNG']);
  assert.match(renderTest(model, env.selection()).content, /org\.junit\.jupiter\.api\.Test/);
  assert.match(renderTest(model, env.selection({ library: 'TestNG' })).content, /org\.testng\.annotations\.Test/);
  await assert.rejects(fs.stat(path.join(env.testRoot, 'demo/WorkerTest.java')), { code: 'ENOENT' });
});

test('Gradle Create Test refuses comments, computed declarations, changed builds and ambiguous descriptors', async t => {
  for (const build of [
    '// dependencies { testImplementation("org.junit.jupiter:junit-jupiter") }\ndependencies { testImplementation("org.assertj:assertj-core:3.27.3") }',
    'dependencies { testImplementation(libs.junit.jupiter) }',
    'dependencies { testCompileOnly("org.junit.jupiter:junit-jupiter:5.11.4") }',
    'dependencies { testCompileOnly("org.testng:testng:7.11.0") }',
    'dependencies { if (useJUnit) { testImplementation("org.junit.jupiter:junit-jupiter") } }',
    'dependencies { testImplementation(platform("org.junit:junit-bom:5.11.4")) }',
    'dependencies { testImplementation("org.junit.jupiter:junit-jupiter:${junitVersion}") }'
  ]) {
    const env = await fixture(t, { tool: 'gradle', build });
    await assert.rejects(env.prepare(), /direct literal JUnit 5 or TestNG/i);
  }
  const changed = await fixture(t, { tool: 'gradle' });
  const model = await changed.prepare();
  await fs.appendFile(path.join(changed.root, changed.buildName), '\n// edited after review\n');
  await assert.rejects(publishTest(model, changed.selection(), changed.current()), /changed/i);
  await assert.rejects(fs.stat(path.join(changed.testRoot, 'demo/WorkerTest.java')), { code: 'ENOENT' });
  const ambiguous = await fixture(t, { tool: 'gradle' });
  await fs.writeFile(path.join(ambiguous.root, 'build.gradle'), "dependencies { testImplementation 'org.junit.jupiter:junit-jupiter' }");
  await assert.rejects(ambiguous.prepare(), /one ordinary Gradle build file/i);
});

test('Gradle Java class reaches the existing Create Test dialog and Cancel writes no file', async t => {
  const env = await fixture(t, { tool: 'gradle' });
  const commands = new Map();
  let dialogRequest;
  const uri = fsPath => ({ scheme: 'file', fsPath });
  const document = { uri: uri(env.source), languageId: 'java', version: 1,
    getText: () => sourceText, isDirty: false, isClosed: false };
  const vscode = {
    CodeActionKind: { QuickFix: 'quickfix', RefactorRewrite: 'refactor.rewrite' },
    CodeAction: class { constructor(title, kind) { this.title = title; this.kind = kind; } },
    languages: { registerCodeActionsProvider: () => ({ dispose() {} }) },
    commands: {
      registerCommand(id, action) { commands.set(id, action); return { dispose() { commands.delete(id); } }; },
      async executeCommand(id, request) {
        assert.equal(id, 'rocketbrain.desktop.createTestDialog');
        dialogRequest = request;
        return { status: 'cancelled' };
      }
    },
    workspace: { isTrusted: true, getWorkspaceFolder: () => ({ uri: uri(env.root) }) },
    window: { activeTextEditor: { document }, showErrorMessage: message => assert.fail(message) }
  };
  const adapter = registerCreateTest(vscode, { workbench: { getSnapshot: () => ({ projects: env.projects }) } });
  try {
    await commands.get(COMMAND)();
    assert.equal(dialogRequest.library, 'JUnit 5');
    assert.deepEqual(dialogRequest.libraries, ['JUnit 5']);
    assert.equal(dialogRequest.className, 'WorkerTest');
    assert.deepEqual(dialogRequest.methods.map(method => method.id), ['work', 'count']);
    await assert.rejects(fs.stat(path.join(env.testRoot, 'demo/WorkerTest.java')), { code: 'ENOENT' });
  } finally { adapter.dispose(); }
});

test('TestNG-only project opens Create Test with its observed library selected', async t => {
  const env = await fixture(t, { tool: 'gradle', build: 'dependencies { testImplementation("org.testng:testng:7.11.0") }' });
  const uri = fsPath => ({ scheme: 'file', fsPath });
  const document = { uri: uri(env.source), languageId: 'java', version: 1,
    getText: () => sourceText, isDirty: false, isClosed: false };
  const vscode = { workspace: { isTrusted: true, getWorkspaceFolder: () => ({ uri: uri(env.root) }) },
    window: { activeTextEditor: { document } },
    CodeActionKind: { QuickFix: 'quickfix', RefactorRewrite: 'refactor.rewrite' },
    languages: { registerCodeActionsProvider: () => ({ dispose() {} }) },
    commands: { registerCommand: () => ({ dispose() {} }) } };
  const adapter = registerCreateTest(vscode, { workbench: { getSnapshot: () => ({ projects: env.projects }) } });
  try {
    const request = await adapter.prepare();
    assert.equal(request.library, 'TestNG');
    assert.deepEqual(request.libraries, ['TestNG']);
    adapter.cancel(request);
    await assert.rejects(adapter.preview({ session: request.session,
      selection: env.selection({ library: 'TestNG' }) }), /no longer open/i);
    await assert.rejects(fs.stat(path.join(env.testRoot, 'demo/WorkerTest.java')), { code: 'ENOENT' });
  } finally { adapter.dispose(); }
});

test('Create Test fails closed when source, POM, roots or methods are outside the supported contract', async t => {
  const env = await fixture(t);
  const model = await env.prepare();
  await assert.rejects(publishTest(model, env.selection(), { ...env.current(), sourceVersion: 2 }), /changed/i);
  await fs.writeFile(path.join(env.root, 'pom.xml'), '<project/>');
  await assert.rejects(publishTest(model, env.selection(), env.current()), /changed/i);
  await assert.rejects(env.prepare(), /direct JUnit 5 or TestNG/i);
  assert.throws(() => renderTest(model, env.selection({ methods: ['missing'] })), /Choose at least one/);
  assert.throws(() => renderTest(model, env.selection({ className: '../Other' })), /valid Java/);
  const missingRoot = await fixture(t, { noTestRoot: true });
  await assert.rejects(missingRoot.prepare(), /Test Sources Root/i);
  const overloaded = await fixture(t, { source: 'package demo; public class Worker { public void work() {} public void work(int n) {} }' });
  await assert.rejects(overloaded.prepare(), /distinct names/i);
});

test('desktop adapter cancel leaves no file, reentry generates once, and Quick Fix appears on class name', async t => {
  const env = await fixture(t);
  const commands = new Map();
  let provider, cancelledSession, dialog = async request => {
    cancelledSession = request.session;
    return { status: 'cancelled' };
  };
  const uri = fsPath => ({ scheme: 'file', fsPath });
  const document = { uri: uri(env.source), languageId: 'java', version: 1,
    getText: () => sourceText, isDirty: false, isClosed: false, offsetAt: position => position };
  const vscode = {
    Uri: { file: uri },
    CodeActionKind: { QuickFix: 'quickfix', RefactorRewrite: 'refactor.rewrite' },
    CodeAction: class { constructor(title, kind) { this.title = title; this.kind = kind; } },
    languages: { registerCodeActionsProvider(_selector, value) { provider = value; return { dispose() {} }; } },
    commands: {
      registerCommand(name, handler) { commands.set(name, handler); return { dispose() { commands.delete(name); } }; },
      executeCommand(name, ...args) { return name === 'rocketbrain.desktop.createTestDialog'
        ? dialog(...args) : commands.get(name)(...args); }
    },
    workspace: { isTrusted: true, getWorkspaceFolder: () => ({ uri: uri(env.root) }) },
    window: { activeTextEditor: { document }, showErrorMessage: message => assert.fail(message),
      showTextDocument: async () => ({}) }
  };
  const adapter = registerCreateTest(vscode, { workbench: { getSnapshot: () => ({ projects: env.projects }) } });
  const cursor = sourceText.indexOf('Worker');
  assert.equal(provider.provideCodeActions(document, { start: cursor })[0].command.command, COMMAND);
  assert.deepEqual(provider.provideCodeActions(document, { start: 0 }), []);
  await commands.get(COMMAND)();
  await assert.rejects(fs.stat(path.join(env.testRoot, 'demo/WorkerTest.java')), { code: 'ENOENT' });
  await assert.rejects(adapter.preview({ session: cancelledSession, selection: env.selection() }), /no longer open/i);
  dialog = async request => {
    const selection = env.selection({ methods: ['count'] });
    const preview = await vscode.commands.executeCommand('rocketbrain.java.createTest.preview',
      { session: request.session, selection });
    assert.match(preview.content, /testCount/);
    await vscode.commands.executeCommand('rocketbrain.java.createTest.apply', { session: request.session, selection });
    return { status: 'created' };
  };
  await commands.get(COMMAND)();
  assert.match(await fs.readFile(path.join(env.testRoot, 'demo/WorkerTest.java'), 'utf8'), /testCount/);
  const reentry = await adapter.prepare();
  await assert.rejects(adapter.preview({ session: reentry.session, selection: env.selection() }), /already exists/i);
  adapter.cancel(reentry);
  adapter.dispose();
});
