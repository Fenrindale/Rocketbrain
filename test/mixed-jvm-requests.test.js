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
const { definitionForCompiledReference } = require('../src/java/mixed-jvm-symbols');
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

// A project that was built and indexed, and what the editor does with it. files: more of them, or others; build: what a build does with the project.
async function built(t, { tool = 'gradle', files = {}, build = () => {} } = {}) {
  const area = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-mixed-asked-'))), root = path.join(area, 'shop'), jdk = path.join(area, 'jdk');
  t.after(() => fs.rmSync(area, { recursive: true, force: true }));
  const at = name => path.join(root, ...name.split('/')), put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  const all = { ...FILES, ...files }, classes = Object.keys(all).filter(name => name.endsWith('.class')).length;
  for (const [name, text] of Object.entries(all)) put(at(name), text);
  put(path.join(jdk, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'), ''); put(path.join(jdk, 'release'), 'JAVA_VERSION="25"\n');
  await delay(60);
  const project = { root, uri: pathToFileURL(root).href, tool, languages: ['java', 'kotlin'] }, documents = new Map(), providers = [], readText = fs.readFileSync;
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
    discoverTasks: async () => [{ id: 'classes', name: tool === 'maven' ? 'compile' : ':classes' }], runTask: async () => { build({ at, put }); return { state: 'succeeded', task: ':classes' }; }, track: run => run() });
  t.after(() => mixed.dispose());
  const again = () => mixed.buildAndIndex({ projectUri: project.uri, allowProjectExecution: true });
  if (tool === 'gradle') assert.equal((await again()).classes, classes); else await again();
  const till = open('src/main/java/shop/Till.java'), on = word => { const lines = till.getText().split('\n'), line = lines.findIndex(text => text.includes(word)); return { line, character: lines[line].indexOf(word) + 1 }; };
  return { root, at, put, mixed, again, open, till, on, /** Ctrl+hover and Ctrl+B. */ ask: (word = 'total') => providers[0].provideDefinition(till, on(word)), askIn: (document, position) => providers[0].provideDefinition(document, position), /** The command, which says why it cannot go there. */ go: (word = 'total') => mixed.definition({ document: till, position: on(word) }) };
}
const isPrice = (found, project) => { assert.equal(found?.uri.fsPath, project.at('src/main/kotlin/shop/Price.kt')); assert.deepEqual((found.selection ?? found.range).at, [2, 6, 2, 11]); };

test('a declaration of the other language is found again and again without reading a source or a class', async t => {
  const project = await built(t), reads = countReads(t, project.root);
  for (let time = 0; time < 5; time++) isPrice(await project.ask(), project);
  isPrice(await project.go(), project);
  assert.deepEqual(reads.files(), []);
  reads.folders(); assert.equal(await project.ask('sum'), undefined); assert.deepEqual([reads.files(), reads.folders()], [[], []], 'the pointer on a word that leads nowhere asks nothing of the disk');
});

test('the name of a type of the other language leads to it, not only a call', async t => {
  const project = await built(t), found = await project.ask('Price');
  assert.equal(found?.uri.fsPath, project.at('src/main/kotlin/shop/Price.kt')); assert.deepEqual(found.range.at, [1, 6, 1, 11]);
  assert.equal(await project.ask('int'), undefined); assert.equal(await project.ask('Till'), undefined);
});

test('which type a name means is said by the file, its imports and its package', () => {
  const source = (name, text) => ({ file: path.resolve('src', name), text, language: name.endsWith('.kt') ? 'kotlin' : 'java', package: /package ([\w.]+)/u.exec(text)[1] });
  const type = (name, file) => ({ name, source: file, superName: 'java/lang/Object', methods: [], calls: [] });
  const others = [source('shop/Price.kt', 'package shop\nclass Price {\n  enum class Kind { NET }\n}\nannotation class Dear\nobject Rates\n'), source('bank/Price.kt', 'package bank\nclass Price\nclass Loan\n'), source('post/Loan.kt', 'package post\nclass Loan\n'), source('shop/Slip.java', 'package shop;\npublic class Slip {}\n')];
  const classes = [type('shop/Price', 'Price.kt'), type('shop/Price$Kind', 'Price.kt'), type('shop/Dear', 'Price.kt'), type('shop/Rates', 'Price.kt'), type('bank/Price', 'Price.kt'), type('bank/Loan', 'Price.kt'), type('post/Loan', 'Loan.kt'), type('shop/Slip', 'Slip.java')];
  /** Where the name before the mark | goes to. */
  const goes = (name, marked) => {
    const text = marked.replace('|', ''), use = source(name, text), found = definitionForCompiledReference({ sources: { files: [use, ...others] }, classes }, { file: use.file, offset: marked.indexOf('|') - 1 });
    if (found) { const target = others.find(item => item.file === found.file); assert.equal(target.text.slice(found.range.start, found.range.end), found.owner.split(/[/$]/u).at(-1)); }
    return found?.owner;
  };
  const java = (body, imports = '') => goes('shop/Use.java', `package shop;\n${imports}\nclass Use {\n  ${body}\n}\n`), kotlin = (body, imports = '') => goes('shop/Use.kt', `package shop\n${imports}\nclass Use {\n  ${body}\n}\n`);
  for (const [body, imports, wanted] of [
    ['Price| price;', '', 'shop/Price'], ['java.util.List<Price|> all;', '', 'shop/Price'], ['Object of(Object any) { return (Price|) any; }', '', 'shop/Price'], ['@Dear| int sum;', '', 'shop/Dear'], ['@Dear|() int sum;', '', 'shop/Dear'],
    ['Object all = Rates|.INSTANCE;', '', 'shop/Rates'], ['Price.Kind| kind;', '', 'shop/Price$Kind'], ['Price|.Kind kind;', '', 'shop/Price'],
    ['Price| price;', 'import bank.Price;', 'bank/Price'], ['Price| price;', 'import bank.*;', 'shop/Price'], ['Loan| loan;', 'import bank.*;', 'bank/Loan'], ['bank.Price| price;', '', 'bank/Price'], ['', 'import bank.Loan|;', 'bank/Loan'],
    ['Loan| loan;', '', undefined], ['Loan| loan;', 'import bank.*;\nimport post.*;', undefined], ['Price| price;', 'import other.Price;', undefined], ['Price| price; static class Price {}', '', undefined], ['Slip| slip;', '', undefined],
    ['int price|;', '', undefined], ['Object of() { return this.Price|; }', '', undefined], ['Object of() { return of().Price|; }', '', undefined], ['String text = "Price|";', '', undefined]
  ]) assert.equal(java(body, imports), wanted, `${imports} ${body}`);
  for (const [body, imports, wanted] of [
    ['val slip: Slip|? = null', '', 'shop/Slip'], ['val slip: Paper|? = null', 'import shop.Slip as Paper', 'shop/Slip'], ['', 'import shop.Slip|', 'shop/Slip'], ['val slip: shop.Slip|? = null', '', 'shop/Slip'], ['val price: Price|? = null', '', undefined]
  ]) assert.equal(kotlin(body, imports), wanted, `${imports} ${body}`);
});

test('after a change from outside a Maven build compiles again what the Java engine could not, and the names lead somewhere again', async t => {
  const till = 'target/classes/shop/Till.class', price = 'target/classes/shop/Price.class', drawer = 'target/classes/shop/Drawer.class', note = 'target/classes/shop/Note.class', other = 'target/classes/shop/Paper.class';
  const sound = { [till]: FILES['build/classes/java/main/shop/Till.class'], [drawer]: 'class\tshop/Drawer\tDrawer.java\tjava/lang/Object', [note]: 'class\tshop/Note\tDrawer.java\tjava/lang/Object\nmethod\tput\t(Lshop/Price;)I\t3\ncall\t3\tshop/Price\ttotal\t()I', [other]: 'class\tshop/Paper\tPaper.java\tjava/lang/Object' };
  const madeFrom = { [till]: 'Till', [drawer]: 'Drawer', [other]: 'Paper' }, made = [];
  // Maven compiles a source again where its class is missing or older, and Kotlin at every build.
  const build = ({ at, put }) => {
    put(at(price), FILES['build/classes/kotlin/main/shop/Price.class']);
    const isOld = Object.entries(madeFrom).filter(([name, from]) => !fs.existsSync(at(name)) || fs.statSync(at(name)).mtimeMs < fs.statSync(at(`src/main/java/shop/${from}.java`)).mtimeMs).map(([, from]) => from); made.push(isOld);
    for (const [name, text] of Object.entries(sound)) if (isOld.includes(madeFrom[name] ?? 'Drawer')) put(at(name), text);
  };
  const files = { 'pom.xml': '<project/>', 'src/main/java/shop/Drawer.java': 'package shop;\nclass Drawer {}\nclass Note { int put(Price price) { return price.total(); } }\n', 'src/main/java/shop/Paper.java': 'package shop;\nclass Paper {}\n' };
  const project = await built(t, { tool: 'maven', files, build }), drawn = project.open('src/main/java/shop/Drawer.java');
  isPrice(await project.ask(), project); assert.deepEqual(made.splice(0), [['Till', 'Drawer', 'Paper']]);
  await project.again(); assert.deepEqual(made.splice(0), [[]], 'where all is sound a build has nothing to do');
  const broken = (name, source, line) => { fs.appendFileSync(project.at(`src/main/java/shop/${source}.java`), '\n'); project.put(project.at(name), `class\tshop/${path.basename(name, '.class')}\t${source}.java\tjava/lang/Object\nmethod\tUnresolved compilation problem: \t()V\t${line}`); };
  broken(till, 'Till', 4); project.till.type(project.till.getText() + '\n'); project.till.isDirty = false;
  await project.again(); isPrice(await project.ask(), project); assert.equal(made.splice(0)[0].includes('Till'), true);
  // The class of Drawer.java that could not be compiled is not the one Maven looks at.
  broken(note, 'Drawer', 3); drawn.type(drawn.getText() + '\n'); drawn.isDirty = false;
  await project.again(); isPrice(await project.askIn(drawn, { line: 2, character: 'class Note { int put(Price price) { return price.t'.length }), project);
});

test('what the Java engine compiles while Maven is at work is compiled once more by Maven', async t => {
  const till = 'target/classes/shop/Till.class', price = 'target/classes/shop/Price.class', sound = { [till]: FILES['build/classes/java/main/shop/Till.class'], [price]: FILES['build/classes/kotlin/main/shop/Price.class'] };
  const uncompiled = 'class\tshop/Till\tTill.java\tjava/lang/Object\nmethod\tUnresolved compilation problem: \t()V\t4'; let builds = 0, wakesAt = 1, isStubborn = false;
  // The engine empties the folder and writes its own class. It is newer than the source, and then Maven leaves it as it is. Kotlin is compiled at every build.
  const build = ({ at, put }) => { builds++; if (builds === wakesAt || isStubborn) { fs.rmSync(at('target/classes'), { recursive: true, force: true }); put(at(till), uncompiled); } if (!fs.existsSync(at(till))) put(at(till), sound[till]); put(at(price), sound[price]); };
  const project = await built(t, { tool: 'maven', files: { 'pom.xml': '<project/>' }, build });
  assert.equal(builds, 2, 'the first after a start'); isPrice(await project.ask(), project);
  await project.again(); assert.equal(builds, 3, 'where all is sound nothing is built twice'); isPrice(await project.ask(), project);
  // All classes were sound before this one, as after a change of a Kotlin file.
  wakesAt = 4; await project.again(); assert.equal(builds, 5); isPrice(await project.ask(), project);
  // It is not tried for ever.
  isStubborn = true; await project.again(); assert.equal(builds, 7); assert.equal(await project.ask(), undefined);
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
