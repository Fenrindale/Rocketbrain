'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { COMMANDS, registerNewProject } = require('./new-project-vscode');

function fakeVscode() {
  const commands = new Map();
  const vscode = { commands: { registerCommand(id, handler) {
    commands.set(id, handler);
    return { dispose() { commands.delete(id); } };
  } }, window: { async showOpenDialog() { return []; } } };
  return { vscode, commands };
}

test('reviewed creation is callable through the desktop command contract and exposes progress', async () => {
  const { vscode, commands } = fakeVscode();
  const request = { kind: 'empty' };
  const calls = [];
  const controller = registerNewProject(vscode, {
    review: async input => { calls.push(['review', input]); return { status: 'ready', reviewId: 'review-1' }; },
    create: async (input, options) => {
      calls.push(['create', input, options.reviewId]);
      options.onProgress({ phase: 'writing', file: '.gitignore' });
      assert.deepEqual(await commands.get(COMMANDS.status)(), { phase: 'writing', file: '.gitignore' });
      return { status: 'created', location: 'D:\\Workspace\\Demo' };
    }
  });
  assert.deepEqual(await commands.get(COMMANDS.review)(request), { status: 'ready', reviewId: 'review-1' });
  assert.equal((await commands.get(COMMANDS.create)({ request, reviewId: 'review-1' })).status, 'created');
  assert.deepEqual(calls.map(item => item[0]), ['review', 'create']);
  assert.deepEqual(await commands.get(COMMANDS.status)(), { phase: 'created' });
  controller.dispose();
  assert.equal(commands.size, 0);
});

test('missing review is rejected and cancellation reaches the active creation signal', async () => {
  const { vscode, commands } = fakeVscode();
  const controller = registerNewProject(vscode, { create: async (_input, options) => new Promise(resolve => {
    options.signal.addEventListener('abort', () => resolve({ status: 'cancelled' }), { once: true });
  }) });
  assert.equal((await commands.get(COMMANDS.create)({ request: {} })).code, 'review-required');
  const pending = commands.get(COMMANDS.create)({ request: {}, reviewId: 'review-1' });
  assert.equal((await commands.get(COMMANDS.create)({ request: {}, reviewId: 'review-1' })).code, 'creation-in-progress');
  assert.equal((await commands.get(COMMANDS.cancel)()).status, 'cancel-requested');
  assert.equal((await pending).status, 'cancelled');
  assert.deepEqual(await commands.get(COMMANDS.status)(), { phase: 'cancelled' });
  controller.dispose();
});

test('wizard defaults report a detected JDK and opening preserves Safe Mode and import outcomes', async () => {
  const { vscode, commands } = fakeVscode();
  const events = [];
  const folder = process.cwd();
  let imported = { status: 'observed-sources' };
  vscode.workspace = { getConfiguration: () => ({ get: () => undefined }) };
  vscode.Uri = { file: fsPath => ({ fsPath }) };
  vscode.commands.executeCommand = async (id, ...args) => {
    events.push([id, ...args]);
    return id === 'rocketbrain.java.importProject' ? imported : undefined;
  };
  const controller = registerNewProject(vscode, {
    context: { globalStoragePath: path.join(folder, '.global-storage-test') },
    detectJdk: () => ({ path: path.join(folder, 'jdk'), version: 25 })
  });
  const defaults = await commands.get(COMMANDS.defaults)();
  assert.ok(path.isAbsolute(defaults.parent));
  assert.equal(defaults.jdkHome, path.join(folder, 'jdk'));
  assert.equal(defaults.javaVersion, 25);
  assert.equal((await commands.get(COMMANDS.open)({ path: folder, safeMode: true, openInNewWindow: true })).status,
    'opening');
  assert.deepEqual(events.at(-1), ['vscode.openFolder', { fsPath: folder }, { forceNewWindow: true }]);
  assert.equal(events.some(event => event[0] === 'rocketbrain.java.importProject'), false);
  assert.equal((await commands.get(COMMANDS.open)({ path: folder, safeMode: false })).status,
    'observed-sources');
  assert.equal(events.at(-1)[0], 'rocketbrain.java.importProject');
  imported = { status: 'not-discovered' };
  assert.equal((await commands.get(COMMANDS.open)({ path: folder })).status, 'not-discovered');
  imported = { status: 'unsupported' };
  assert.equal((await commands.get(COMMANDS.open)({ path: folder })).status, 'opening');
  assert.equal(events.at(-1)[0], 'vscode.openFolder');
  assert.equal((await commands.get(COMMANDS.open)({ path: path.parse(folder).root })).code,
    'invalid-project');
  controller.dispose();
});

test('wizard defaults read application defaults for future projects and ignore an invalid parent', async () => {
  const { vscode, commands } = fakeVscode();
  const values = new Map([
    ['defaultParent', path.join(process.cwd(), 'NewProjects')],
    ['defaultBuildSystem', 'gradle'], ['defaultGradleDsl', 'groovy'],
    ['defaultGroupId', 'org.example.ledger'], ['defaultCreateGitRepository', true],
    ['defaultAddSampleCode', false],
  ]);
  vscode.workspace = { getConfiguration(section) {
    assert.equal(section, 'rocketbrain.java.newProject');
    return { get: (key, fallback) => values.has(key) ? values.get(key) : fallback };
  } };
  const controller = registerNewProject(vscode, { detectJdk: () => undefined });
  let defaults = await commands.get(COMMANDS.defaults)();
  assert.deepEqual({ parent: defaults.parent, buildSystem: defaults.buildSystem,
    gradleDsl: defaults.gradleDsl, groupId: defaults.groupId,
    createGitRepository: defaults.createGitRepository, addSampleCode: defaults.addSampleCode },
  { parent: values.get('defaultParent'), buildSystem: 'gradle', gradleDsl: 'groovy',
    groupId: 'org.example.ledger', createGitRepository: true, addSampleCode: false });
  values.set('defaultParent', 'relative/not-a-project-root');
  values.set('defaultBuildSystem', 'other');
  defaults = await commands.get(COMMANDS.defaults)();
  assert.ok(path.isAbsolute(defaults.parent));
  assert.notEqual(defaults.parent, 'relative/not-a-project-root');
  assert.equal(defaults.buildSystem, 'intellij');
  controller.dispose();
});

test('saved defaults reach a newly created Gradle project without changing the current project', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-default-project-test-'));
  t.after(async () => {
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    assert.match(path.basename(root), /^rocketbrain-default-project-test-/);
    await fs.rm(root, { recursive: true, force: true });
  });
  const parent = path.join(root, 'new-projects');
  const currentProject = path.join(root, 'current-project');
  const jdkHome = path.join(root, 'fake-jdk');
  await fs.mkdir(parent);
  await fs.mkdir(currentProject);
  await fs.writeFile(path.join(currentProject, 'settings.txt'), 'current project settings\n');
  await fs.mkdir(path.join(jdkHome, 'bin'), { recursive: true });
  const suffix = process.platform === 'win32' ? '.exe' : '';
  await Promise.all(['java', 'javac'].map(name => fs.writeFile(path.join(jdkHome, 'bin', name + suffix), 'test')));
  await fs.writeFile(path.join(jdkHome, 'release'), 'JAVA_VERSION="25.0.5"\n');
  const { vscode, commands } = fakeVscode();
  const values = new Map([
    ['defaultParent', parent], ['defaultBuildSystem', 'gradle'], ['defaultGradleDsl', 'groovy'],
    ['defaultGroupId', 'org.example.ledger'], ['defaultCreateGitRepository', false],
    ['defaultAddSampleCode', false],
  ]);
  vscode.workspace = { getConfiguration(section) {
    return { get: (key, fallback) => section === 'rocketbrain.java.newProject'
      ? values.has(key) ? values.get(key) : fallback : undefined };
  } };
  const controller = registerNewProject(vscode, { detectJdk: () => ({ path: jdkHome, version: 25 }) });
  const defaults = await commands.get(COMMANDS.defaults)();
  const request = { kind: 'language', language: 'java', name: 'Ledger',
    location: path.join(defaults.parent, 'Ledger'), jdkHome: defaults.jdkHome,
    buildSystem: defaults.buildSystem, gradleDsl: defaults.gradleDsl,
    groupId: defaults.groupId, artifactId: 'ledger',
    createGitRepository: defaults.createGitRepository, addSampleCode: defaults.addSampleCode };
  const review = await commands.get(COMMANDS.review)(request);
  assert.equal(review.status, 'ready');
  const created = await commands.get(COMMANDS.create)({ request, reviewId: review.reviewId });
  assert.equal(created.status, 'created');
  assert.equal(created.location, path.join(parent, 'Ledger'));
  const build = await fs.readFile(path.join(created.location, 'build.gradle'), 'utf8');
  assert.match(build, /group = 'org\.example\.ledger'/);
  assert.deepEqual((await fs.readdir(created.location)).sort(),
    ['.gitignore', 'build.gradle', 'settings.gradle', 'src']);
  assert.equal(await fs.readFile(path.join(currentProject, 'settings.txt'), 'utf8'), 'current project settings\n');
  controller.dispose();
});
