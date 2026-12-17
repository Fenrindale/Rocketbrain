'use strict';

// The commands behind the New Project window (src/java/new-project-vscode.js): what the window is told before it opens, what is at a
// place, the JDK list, Spring Boot metadata, and Create with its memory of the JDK for the window that opens the project.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { COMMANDS, createSpringProject, jdkRow, registerNewProject } = require('./new-project-vscode');
const { keptProjectJdk } = require('./project-sdks');

async function sandbox(t) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rb-new-project-ui-')));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const jdk = async (name, release, vendor) => {
    const home = path.join(root, name), suffix = process.platform === 'win32' ? '.exe' : '';
    await fs.mkdir(path.join(home, 'bin'), { recursive: true });
    for (const tool of ['java', 'javac']) await fs.writeFile(path.join(home, 'bin', tool + suffix), 'stand-in');
    await fs.writeFile(path.join(home, 'release'), `IMPLEMENTOR="${vendor}"\nJAVA_VERSION="${release}"\n`);
    return home;
  };
  return { root, jdk };
}

function fakeVscode({ settings = {}, picked } = {}) {
  const commands = new Map(), saved = new Map(), updates = [];
  const memory = () => { const values = new Map(); return { get: name => values.get(name), update: async (name, value) => { values.set(name, value); }, values }; };
  const vscode = {
    commands: { registerCommand(id, run) { commands.set(id, run); return { dispose() { commands.delete(id); } }; } },
    ConfigurationTarget: { Global: 1 },
    workspace: { isTrusted: true, workspaceFolders: [], getConfiguration: section => ({ get: (name, usual) => settings[`${section}.${name}`] ?? usual, update: async (name, value, target) => { updates.push([`${section}.${name}`, value, target]); } }) },
    window: { showOpenDialog: async options => { saved.set('dialog', options); return picked ? [{ fsPath: picked }] : undefined; } },
  };
  const context = { globalState: memory(), globalStorageUri: undefined };
  return { vscode, commands, run: (id, ...args) => commands.get(id)(...args), context, updates, saved };
}

test('the JDK rows name the release, the maker and the version', async t => {
  const { jdk } = await sandbox(t), home = await jdk('openjdk-20', '20.0.2', 'Oracle Corporation');
  assert.deepEqual(jdkRow({ path: home, version: '20.0.2', major: 20 }), { name: '20', detail: 'Oracle OpenJDK 20.0.2', path: home, release: 20 });
});

test('start tells the window the JDKs, the settings for new projects and the place', async t => {
  const { root, jdk } = await sandbox(t), home = await jdk('temurin-21', '21.0.4', 'Eclipse Adoptium');
  const settings = { 'rocketbrain.java.newProject.defaultParent': root, 'rocketbrain.java.newProject.defaultBuildSystem': 'gradle', 'rocketbrain.java.newProject.defaultGroupId': ' com.shop ', 'rocketbrain.java.newProject.defaultCreateGitRepository': true };
  const { vscode, run, context } = fakeVscode({ settings }), made = registerNewProject(vscode, { context, discoverJdks: () => [{ path: home, version: '21.0.4', major: 21 }] });
  t.after(() => made.dispose());
  const facts = await run(COMMANDS.start);
  assert.equal(facts.parent, root);
  assert.deepEqual(facts.jdks, [{ name: '21', detail: 'Eclipse Temurin 21.0.4', path: home, release: 21 }]);
  assert.deepEqual([facts.buildSystem, facts.gradleDsl, facts.groupId, facts.addSampleCode, facts.createGitRepository, facts.endpoint, facts.templates], ['gradle', 'kotlin', 'com.shop', true, true, 'https://start.spring.io/', []]);
  assert.ok(facts.gradle.length && facts.groovy.length);
  context.globalState.values.set('rocketbrain.java.newProject.last.v1', { kind: 'kotlin', gradleVersion: '8.14.9' });
  assert.deepEqual(await run(COMMANDS.start).then(value => [value.kind, value.gradleVersion]), ['kotlin', '8.14.9']);
});

test('look tells what is at a place: nothing, an empty folder, a folder with files or a file', async t => {
  const { root } = await sandbox(t), { vscode, run } = fakeVscode(), made = registerNewProject(vscode, {}); t.after(() => made.dispose());
  await fs.mkdir(path.join(root, 'empty')); await fs.writeFile(path.join(root, 'file.txt'), 'x');
  assert.deepEqual(await Promise.all([path.join(root, 'none'), path.join(root, 'empty'), root, path.join(root, 'file.txt'), 'relative'].map(place => run(COMMANDS.look, place))), ['missing', 'empty', 'full', 'file', 'missing']);
});

test('Add JDK from Disk adds the folder to the list; a folder that is no JDK is refused', async t => {
  const { root, jdk } = await sandbox(t), home = await jdk('corretto-17', '17.0.9', 'Amazon.com Inc.');
  const { vscode, run, context, saved } = fakeVscode({ picked: home }), made = registerNewProject(vscode, { context, discoverJdks: () => [] }); t.after(() => made.dispose());
  assert.deepEqual(await run(COMMANDS.pickJdk), { name: '17', detail: 'Amazon Corretto 17.0.9', path: home, release: 17 });
  assert.equal(saved.get('dialog').title, 'Select Home Directory for JDK');
  assert.deepEqual((await run(COMMANDS.start)).jdks.map(item => item.path), [home]);
  const other = fakeVscode({ picked: root }), more = registerNewProject(other.vscode, { context: other.context, discoverJdks: () => [] }); t.after(() => more.dispose());
  await assert.rejects(other.run(COMMANDS.pickJdk), /not the home of a JDK/u);
});

test('Spring Boot metadata comes from the service named, and Server URL is kept in the settings', async t => {
  const asked = [], spring = { metadata: async input => { asked.push(input); if (input.endpoint === 'https://down.example.invalid/') throw Error('offline'); if (input.endpoint === 'https://old.example.invalid/') throw Object.assign(Error('Initializr returned HTTP 404. No project files were written.'), { code: 'ROCKETBRAIN_SPRING_HTTP' }); return { bootVersion: '4.1.0' }; } };
  const { vscode, run, updates } = fakeVscode(), made = registerNewProject(vscode, { spring }); t.after(() => made.dispose());
  assert.deepEqual(await run(COMMANDS.spring, { endpoint: 'https://start.example.invalid/', bootVersion: '4.0.6' }), { metadata: { bootVersion: '4.1.0' } });
  assert.deepEqual(asked[0], { endpoint: 'https://start.example.invalid/', bootVersion: '4.0.6' });
  assert.deepEqual(await run(COMMANDS.spring, { endpoint: 'https://down.example.invalid/' }), { message: 'The service did not answer.' });
  assert.deepEqual(await run(COMMANDS.spring, { endpoint: 'https://old.example.invalid/' }), { message: 'Initializr returned HTTP 404.' });
  assert.equal(await run(COMMANDS.spring, { saveEndpoint: 'https://mine.example.invalid/' }), undefined);
  assert.deepEqual(updates, [['rocketbrain.spring.initializr.endpoint', 'https://mine.example.invalid/', 1]]);
});

test('Create remembers the kind and keeps the JDK for the folder; a second Create waits and Cancel stops the first', async t => {
  const { root } = await sandbox(t), calls = [];
  let release; const create = (input, options) => { calls.push([input, options]); return new Promise(done => { release = done; options.signal.addEventListener('abort', () => done({ status: 'cancelled' })); }); };
  const { vscode, run, context } = fakeVscode(), made = registerNewProject(vscode, { context, create, wrapper: path.join(root, 'wrapper') }); t.after(() => made.dispose());
  const input = { kind: 'java', name: 'shop', parent: root, buildSystem: 'gradle', gradleVersion: '9.9.4', jdkHome: path.join(root, 'jdk') }, first = run(COMMANDS.create, input);
  await new Promise(setImmediate);
  assert.deepEqual(await run(COMMANDS.create, input), { status: 'failed', code: 'creation-in-progress', message: 'A project is already being created.' });
  assert.equal(calls[0][1].wrapper, path.join(root, 'wrapper'));
  release({ status: 'created', location: path.join(root, 'shop') });
  assert.equal((await first).status, 'created');
  assert.deepEqual(context.globalState.values.get('rocketbrain.java.newProject.last.v1'), { kind: 'java', gradleVersion: '9.9.4' });
  assert.equal(keptProjectJdk(context.globalState, path.join(root, 'shop')), path.join(root, 'jdk'));
  const second = run(COMMANDS.create, { ...input, name: 'other' }); await new Promise(setImmediate);
  assert.deepEqual(await run(COMMANDS.cancel), { status: 'cancel-requested' });
  assert.deepEqual(await second, { status: 'cancelled' });
  assert.deepEqual(await run(COMMANDS.cancel), { status: 'idle' });
  assert.equal(keptProjectJdk(context.globalState, path.join(root, 'other')), undefined);
});

test('a Spring Boot project is unpacked from the service into the folder, or the window hears why not', async t => {
  const { root } = await sandbox(t), asked = [];
  const tools = { previewCreate: async input => { asked.push(input); return { reviewId: 'r1', files: [{ path: 'pom.xml' }, { path: 'src/main/java/A.java' }] }; }, apply: async input => { asked.push(input); return { filesWritten: 2 }; } };
  const made = await createSpringProject({ name: 'shop', parent: root, endpoint: 'https://start.example.invalid/', selection: { type: 'maven-project' } }, { tools });
  assert.deepEqual(made, { status: 'created', location: path.join(root, 'shop'), model: 'maven', kept: [], written: 2, build: path.join(root, 'shop', 'pom.xml') });
  assert.equal(asked[0].targetName, 'shop'); assert.deepEqual(asked[1], { reviewId: 'r1', allowWrite: true, allowProjectExecution: true, signal: undefined });
  const down = { previewCreate: async () => { throw Error('socket hang up'); } };
  assert.deepEqual(await createSpringProject({ name: 'shop', parent: root, endpoint: 'https://start.example.invalid/' }, { tools: down }), { status: 'failed', code: 'spring-failed', message: 'start.example.invalid did not answer.' });
  assert.equal((await createSpringProject({ name: 'a?b', parent: root }, { tools })).status, 'failed');
});
