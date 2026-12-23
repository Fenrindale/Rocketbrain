'use strict';

// Go to declaration between Java and Kotlin, after the build of both, as the editor asks for it (src/java/mixed-jvm-vscode.js). Only the
// programs outside are stand-ins: the build, and the JDK that reads the class files, which are here the lines it would report of them.

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const { pathToFileURL } = require('node:url');
const { promisify } = require('node:util');
const { countReads } = require('./helpers/counted-reads');

childProcess.execFile = Object.assign(() => assert.fail('the JDK is asked for a promise'), { [promisify.custom]: async (_java, args) => {
  const copies = fs.readFileSync(args.at(-1), 'utf8').split('\n').map(line => Buffer.from(line, 'base64').toString());
  return { stdout: copies.flatMap((copy, at) => fs.readFileSync(copy, 'utf8').split('\n').map(row => row.replace('\t', `\t${at}\t`))).join('\n') + '\n' };
} });
const { registerMixedJvmWorkbench } = require('../src/java/mixed-jvm-vscode');
const { buildFingerprint } = require('../src/java/workbench-model');

const FILES = {
  'build.gradle': 'plugins {}\n', 'settings.gradle': "rootProject.name = 'shop'\n",
  'src/main/java/shop/Till.java': 'package shop;\nclass Till {\n  int sum(Price price) {\n    return price.total();\n  }\n}\n',
  'src/main/java/shop/Drawer.java': 'package shop;\nclass Drawer {}\n',
  'src/main/kotlin/shop/Price.kt': 'package shop\nclass Price {\n  fun total(): Int {\n    return 7\n  }\n}\n',
  'build/classes/java/main/shop/Till.class': 'class\tshop/Till\tTill.java\tjava/lang/Object\nmethod\tsum\t(Lshop/Price;)I\t4\ncall\t4\tshop/Price\ttotal\t()I',
  'build/classes/kotlin/main/shop/Price.class': 'class\tshop/Price\tPrice.kt\tjava/lang/Object\nmethod\ttotal\t()I\t4'
};
const uriOf = file => ({ scheme: 'file', authority: '', query: '', fragment: '', fsPath: file, toString: () => pathToFileURL(file).href });

// A project that was built and indexed, and what the editor does with it.
async function built(t) {
  const area = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-mixed-asked-'))), root = path.join(area, 'shop'), jdk = path.join(area, 'jdk');
  t.after(() => fs.rmSync(area, { recursive: true, force: true }));
  const at = name => path.join(root, ...name.split('/')), put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  for (const [name, text] of Object.entries(FILES)) put(at(name), text);
  put(path.join(jdk, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'), ''); put(path.join(jdk, 'release'), 'JAVA_VERSION="25"\n');
  await delay(60);
  const project = { root, uri: pathToFileURL(root).href, tool: 'gradle', languages: ['java', 'kotlin'] }, documents = new Map(), providers = [], readText = fs.readFileSync;
  const open = name => {
    const file = at(name); let text = readText(file, 'utf8');
    const document = { uri: uriOf(file), version: 1, isDirty: false, isClosed: false, getText: () => text, offsetAt: ({ line, character }) => text.split('\n').slice(0, line).join('\n').length + (line ? 1 : 0) + character,
      type(next) { text = next; document.version++; document.isDirty = true; } };
    documents.set(file, document); return document;
  };
  const vscode = { Uri: { file: uriOf }, Range: class { constructor(...at) { this.at = at; } }, Location: class { constructor(uri, range) { Object.assign(this, { uri, range }); } },
    commands: { registerCommand: () => ({ dispose() {} }) }, window: {}, languages: { registerDefinitionProvider: (_selector, provider) => { providers.push(provider); return { dispose() {} }; } },
    workspace: { get textDocuments() { return [...documents.values()]; }, getWorkspaceFolder: uri => path.relative(root, uri.fsPath).startsWith('..') ? undefined : { uri: uriOf(root) },
      openTextDocument: async uri => { if (!documents.has(uri.fsPath)) open(path.relative(root, uri.fsPath).replaceAll('\\', '/')); return documents.get(uri.fsPath); } } };
  const mixed = registerMixedJvmWorkbench(vscode, { trusted() {}, java: { getState: () => ({ state: 'running', javaHome: jdk, runtimeIdentity: 'first' }) }, ensureProject: async () => project, getProjects: () => [project], refreshProjects() {},
    discoverTasks: async () => [{ id: 'classes', name: ':classes' }], runTask: async () => ({ state: 'succeeded', task: ':classes' }), track: run => run() });
  t.after(() => mixed.dispose());
  assert.equal((await mixed.buildAndIndex({ projectUri: project.uri, allowProjectExecution: true })).classes, 2);
  const till = open('src/main/java/shop/Till.java'), on = word => { const lines = till.getText().split('\n'), line = lines.findIndex(text => text.includes(word)); return { line, character: lines[line].indexOf(word) + 1 }; };
  return { root, at, put, mixed, open, till, on, /** Ctrl+hover and Ctrl+B. */ ask: (word = 'total') => providers[0].provideDefinition(till, on(word)), /** The command, which says why it cannot go there. */ go: (word = 'total') => mixed.definition({ document: till, position: on(word) }) };
}
const isPrice = (found, project) => { assert.equal(found?.uri.fsPath, project.at('src/main/kotlin/shop/Price.kt')); assert.deepEqual((found.selection ?? found.range).at, [2, 6, 2, 11]); };

test('a declaration of the other language is found again and again without reading a source or a class', async t => {
  const project = await built(t), reads = countReads(t, project.root);
  for (let time = 0; time < 5; time++) isPrice(await project.ask(), project);
  isPrice(await project.go(), project);
  assert.deepEqual(reads.files(), []);
  reads.folders(); assert.equal(await project.ask('sum'), undefined); assert.deepEqual([reads.files(), reads.folders()], [[], []], 'the pointer on a word that leads nowhere asks nothing of the disk');
});

test('a source, a class or a build file that changed on the disk is seen at the next request, and is the only one that is read', async t => {
  const project = await built(t), reads = countReads(t, project.root);
  for (const name of ['src/main/java/shop/Drawer.java', 'src/main/kotlin/shop/Price.kt', 'build/classes/java/main/shop/Till.class', 'build.gradle']) {
    await delay(60); await project.ask(); reads.files(); fs.appendFileSync(project.at(name), '\n// another\n');
    assert.equal(await project.ask(), undefined, `${name}, at once`); await assert.rejects(project.go(), /source, build or output files changed/, name);
    await delay(60); assert.equal(await project.ask(), undefined, name); assert.deepEqual([...new Set(reads.files())], name === 'build.gradle' ? [name, 'settings.gradle'] : [name]);
    assert.equal(await project.ask(), undefined); assert.deepEqual(reads.files(), [], 'an old index costs no more than a new one');
    project.put(project.at(name), FILES[name]); isPrice(await project.ask(), project); await delay(60); isPrice(await project.ask(), project); reads.files(); isPrice(await project.ask(), project); assert.deepEqual(reads.files(), []);
  }
});

test('a file or a folder that came, went or moved is seen at the next request', async t => {
  const project = await built(t), from = project.at('src/main/java/shop'), to = project.at('src/main/java/store');
  for (const name of ['src/main/java/shop/New.java', 'src/main/kotlin/other/New.kt', 'build/classes/kotlin/main/shop/New.class']) { project.put(project.at(name), 'package shop'); await assert.rejects(project.go(), /files changed/, name); fs.rmSync(project.at(name)); isPrice(await project.go(), project); }
  fs.renameSync(from, to); assert.equal(await project.ask(), undefined); fs.renameSync(to, from); isPrice(await project.ask(), project);
  fs.rmSync(project.at('build/classes/kotlin/main/shop/Price.class')); await assert.rejects(project.go(), /files changed/);
});

test('every build file the fingerprint of a project is made of counts', async t => {
  const project = await built(t), asked = [], original = fs.existsSync;
  const mock = t.mock.method(fs, 'existsSync', file => { asked.push(path.basename(file)); return original(file); }); buildFingerprint(project.root); mock.mock.restore();
  assert.ok(asked.length > 1);
  for (const name of asked.filter(name => !FILES[name])) { project.put(project.at(name), '# new\n'); await assert.rejects(project.go(), /files changed/, name); fs.rmSync(project.at(name)); isPrice(await project.go(), project); }
});

test('the text of the open documents counts as it is now', async t => {
  const project = await built(t), price = project.open('src/main/kotlin/shop/Price.kt'); isPrice(await project.ask(), project);
  price.type('\n' + price.getText()); assert.equal(await project.ask(), undefined); await assert.rejects(project.go(), /source or editor changed/);
  price.type(FILES['src/main/kotlin/shop/Price.kt']); price.isDirty = false; isPrice(await project.ask(), project);
  project.till.type(project.till.getText() + ' '); assert.equal(await project.ask(), undefined); assert.equal(await project.go(), undefined);
});
