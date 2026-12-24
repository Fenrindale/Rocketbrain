'use strict';

// Code vision while somebody types: what the Java engine, the disk and Git are asked again, and that every number is still the one a
// fresh question would bring (src/code-vision-vscode.js, src/code-vision-kept.js).

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { setTimeout: sleep } = require('node:timers/promises');
const { test } = require('node:test');
const { javaFile } = require('../src/java/java-syntax');
const { shapeOf, touchedNames } = require('../src/code-vision-kept');
const { COMMANDS, registerCodeVision } = require('../src/code-vision-vscode');
const { invokeGit } = require('../src/vcs/changelist-git');

const CHANGED = 'rocketbrain.desktop.codeVisionChanged';
// The stand-in engine reads the project by itself; a test may count what the module reads.
const { readFile } = fs;
class Position { constructor(line, character) { this.line = line; this.character = character; } }
class Range { constructor(start, end) { this.start = start; this.end = end; } }
function uri(text) {
  const url = new URL(text);
  return { scheme: url.protocol.slice(0, -1), authority: url.host, query: '', get fsPath() { return fileURLToPath(url.href); }, toString: () => url.href };
}
const fileUri = file => uri(pathToFileURL(file).href);
const pointAt = (text, offset) => { const lines = text.slice(0, offset).split('\n'); return { line: lines.length - 1, character: lines.at(-1).length }; };
// The Git extension hands out a new object for the same repository each time.
const another = repository => ({ ...repository });
const offsetAt = (text, { line, character }) => text.split('\n').slice(0, line).reduce((sum, row) => sum + row.length + 1, 0) + character;

/** The types and methods of a text with what stands above each class: enough of Java for the stand-in engine and the outline. */
function classesIn(text) {
  return javaFile(text).parts.filter(part => part.type === 'type' || part.type === 'creation' && part.body).map(part => {
    const named = part.type === 'type', head = named ? text.slice(part.name[1], part.body.start) : text.slice(...part.name);
    return { name: named ? text.slice(...part.name) : '', at: named ? part.name[0] : part.name[0], part, above: named ? head.match(/\w+/g)?.filter(word => !['extends', 'implements'].includes(word)) ?? [] : [head],
      methods: part.body.members.filter(member => member.type === 'method').map(member => ({ name: text.slice(...member.name), at: member.name[0], part: member, isConstructor: member.isConstructor })) };
  });
}

/** counting: more for the service: patience, pause, output. below: the folders around the project. exclude: files.watcherExclude. broken: the error of Git for these arguments, if there is one. */
async function setup(t, { java: more = {}, watched = true, quiet = 0, longest, counting, files = {}, below = '', folder, exclude, broken = () => undefined } = {}) {
  const parent = await fs.realpath(os.tmpdir()), made = await fs.mkdtemp(path.join(parent, 'rb-kept-')), root = path.join(made, below);
  t.after(async () => { const own = await fs.realpath(made); assert.equal(path.dirname(own), parent); assert.match(path.basename(own), /^rb-kept-/); await fs.rm(own, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 }); });
  await fs.mkdir(root, { recursive: true });
  for (const [name, text] of Object.entries(files)) await fs.writeFile(path.join(root, name), text);
  const listeners = new Map(), on = name => run => { const all = listeners.get(name) ?? new Set(); listeners.set(name, all.add(run)); return { dispose: () => all.delete(run) }; };
  const fire = (name, event) => { for (const run of [...listeners.get(name) ?? []]) run(event); };
  const documents = [], commands = new Map(), executed = [], asked = [], ran = [], repository = { rootUri: { fsPath: root }, state: { HEAD: { commit: 'first' }, mergeChanges: [], indexChanges: [], workingTreeChanges: [], onDidChange: on('state') } };

  // What is in the project: an open document as it is now, any other file as it is on the disk. The engine can be behind for some time.
  let behind;
  const project = async () => {
    if (behind && Date.now() < behind.until) return behind.texts;
    const texts = new Map();
    for (const name of await fs.readdir(root)) if (name.endsWith('.java')) texts.set(fileUri(path.join(root, name)).toString(), await readFile(path.join(root, name), 'utf8'));
    for (const document of documents) if (!document.isClosed) texts.set(document.uri.toString(), document.text);
    return texts;
  };
  async function navigate(kind, { textDocument, position }) {
    const texts = await project(), text = texts.get(textDocument.uri), offset = offsetAt(text, position), word = /^\w+/.exec(text.slice(offset))[0];
    const all = [...texts].flatMap(([own, source]) => classesIn(source).map(type => ({ own, source, ...type })));
    const at = (own, source, offset, length) => ({ uri: own, range: { start: pointAt(source, offset), end: pointAt(source, offset + length) } });
    if (kind === 'references') {
      const declared = new Set(all.flatMap(type => [[type.own, type.at], ...type.methods.map(method => [type.own, method.at])]).filter(([, place]) => place !== undefined).map(String));
      return [...texts].flatMap(([own, source]) => [...source.matchAll(new RegExp(`\\b${word}\\b`, 'g'))].filter(match => !declared.has(String([own, match.index])) || match.index !== offset && source.slice(0, match.index).endsWith('new ')).map(match => at(own, source, match.index, word.length)));
    }
    const here = all.find(type => type.own === textDocument.uri && type.at === offset), method = !here && all.find(type => type.own === textDocument.uri && type.methods.some(item => item.at === offset));
    if (kind === 'super') {
      const above = method && all.find(type => method.above.includes(type.name) && type.methods.some(item => item.name === word));
      return above ? [at(above.own, above.source, above.methods.find(item => item.name === word).at, word.length)] : [];
    }
    const below = name => all.filter(type => type.above.includes(name)).flatMap(type => [type, ...type.name ? below(type.name) : []]);
    return below((here ?? method)?.name ?? '').flatMap(type => here ? [at(type.own, type.source, type.at, 1)] : type.methods.filter(item => item.name === word).map(item => at(type.own, type.source, item.at, word.length)));
  }
  const outline = text => {
    const range = part => new Range(new Position(...Object.values(pointAt(text, part.start))), new Position(...Object.values(pointAt(text, part.end))));
    const name = (offset, length) => new Range(pointAt(text, offset), pointAt(text, offset + length));
    return classesIn(text).filter(type => type.name).map(type => ({ name: type.name, kind: text.slice(type.part.start).startsWith('interface') ? 10 : 4, range: range(type.part), selectionRange: name(type.at, type.name.length),
      children: type.methods.map(method => ({ name: `${method.name}()`, kind: method.isConstructor ? 8 : 5, range: range(method.part), selectionRange: name(method.at, method.name.length), children: [] })) }));
  };

  const watcher = { onDidCreate: on('created'), onDidDelete: on('deleted'), onDidChange: on('written'), dispose() {} };
  const vscode = { Uri: { parse: uri }, Position, Range,
    CancellationTokenSource: class { constructor() { this.token = { isCancellationRequested: false }; } cancel() { this.token.isCancellationRequested = true; } dispose() {} },
    // The documents in the editors on the screen; those of another tab are open, too.
    window: { get visibleTextEditors() { return documents.filter(document => !document.isClosed && document.column !== null).map(document => ({ document, viewColumn: document.column })); } },
    workspace: { isTrusted: true, textDocuments: documents, workspaceFolders: [{ uri: folder ? uri(folder) : fileUri(root) }], getConfiguration: section => ({ get: name => section === 'files' && name === 'watcherExclude' ? exclude : undefined }), getWorkspaceFolder: () => ({ name: 'demo' }), onDidChangeTextDocument: on('typed'), onDidSaveTextDocument: on('saved'), onDidCloseTextDocument: on('closed'),
      onDidCreateFiles: on('createdFiles'), onDidDeleteFiles: on('deletedFiles'), onDidRenameFiles: on('renamedFiles'), registerTextDocumentContentProvider: () => ({ dispose() {} }), ...watched && { createFileSystemWatcher: () => watcher } },
    extensions: { getExtension: () => ({ isActive: true, exports: { getAPI: () => ({ repositories: [another(repository)], onDidOpenRepository: on('opened'), onDidCloseRepository: on('left') }) } }) },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; },
      executeCommand: async (id, ...args) => { executed.push(id); return id === 'vscode.executeDocumentSymbolProvider' ? outline(documents.find(item => item.uri.toString() === args[0].toString()).text) : undefined; } } };
  const java = { getState: () => ({ ready: true }), navigationLocations: async (kind, params, token) => { asked.push([kind, params]); while (isHeld) { if (token.isCancellationRequested && isHeld !== 'deaf') return []; await sleep(5); } const answer = await navigate(kind, params); if (kind === 'references') { const action = meanwhile; meanwhile = undefined; await action?.(); } return answer; }, ...more };
  // The engine is busy with something else: a question it is asked meanwhile ends with nothing when it is called off,
  // or, when it does not even hear that, after all.
  let meanwhile, isHeld = false;
  const runGit = async (cwd, args, ...rest) => { ran.push(args[0]); const error = broken(args); if (error) throw error; return invokeGit(cwd, args, ...rest); };
  const service = registerCodeVision(vscode, { java, runGit, quiet, longest, ...counting });
  t.after(() => { isHeld = false; service.dispose(); });
  // The Git extension answers in a later turn.
  await sleep(0);

  /** column: null in a tab behind another one. */
  const open = async (name, column = 1) => {
    const file = path.join(root, name), text = await fs.readFile(file, 'utf8');
    const document = { uri: fileUri(file), languageId: 'java', version: 1, isDirty: false, isClosed: false, column, text, getText: () => document.text };
    documents.push(document);
    return document;
  };
  const type = (document, text) => { document.text = text; document.version++; document.isDirty = true; fire('typed', { document, contentChanges: [{}] }); };
  const save = async document => { await fs.writeFile(document.uri.fsPath, document.text); document.isDirty = false; fire('saved', document); fire('written', document.uri); };
  const git = (args, name = 'Alpha Kim') => execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8',
    env: { ...process.env, GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: 'a@example.invalid', GIT_COMMITTER_NAME: 'Sam', GIT_COMMITTER_EMAIL: 's@example.invalid' } });
  const run = (id, document, more) => commands.get(id)({ uri: document.uri.toString(), version: document.version, ...more });
  /** What the workbench asks after a pause in typing: the declarations, and then each of them. */
  const pause = async (document, { author = false } = {}) => {
    const answer = await run(COMMANDS.declarations, document, { author }), found = {};
    for (const [index, item] of answer.items.entries()) { const { usages, inheritors } = await run(COMMANDS.count, document, { line: item.line, usages: item.usages, inheritors: item.inheritors }); found[found[item.name] ? `${item.name}#${index}` : item.name] = [usages, inheritors].filter(Boolean).join(', '); }
    return found;
  };
  /** The same from a service that keeps nothing, and all the questions it takes. */
  const all = [];
  const fresh = async document => {
    const other = new Map(), second = registerCodeVision({ ...vscode, workspace: { ...vscode.workspace, textDocuments: documents, createFileSystemWatcher: undefined }, commands: { ...vscode.commands, registerCommand: (id, run) => { other.set(id, run); return { dispose() {} }; } } },
      { java: { getState: java.getState, navigationLocations: (kind, params) => { all.push(kind); return navigate(kind, params); } }, runGit });
    const request = { uri: document.uri.toString(), version: document.version }, found = {};
    try {
      for (const [index, item] of (await other.get(COMMANDS.declarations)({ ...request, author: false })).items.entries()) { const { usages, inheritors } = await other.get(COMMANDS.count)({ ...request, line: item.line, usages: item.usages, inheritors: item.inheritors }); found[found[item.name] ? `${item.name}#${index}` : item.name] = [usages, inheritors].filter(Boolean).join(', '); }
    } finally { second.dispose(); }
    return found;
  };
  /** The names the engine was asked about since the last call. */
  const askedNames = () => [...new Set(asked.splice(0).map(([, { textDocument, position }]) => { const text = documents.find(item => item.uri.toString() === textDocument.uri)?.text; return text ? /^\w+/.exec(text.split('\n')[position.line].slice(position.character))[0] : path.basename(textDocument.uri); }))].sort();
  return { root, vscode, service, repository, documents, executed, asked, all, ran, fire, open, type, save, git, run, pause, fresh, askedNames, meet: action => { meanwhile = action; }, busy: value => { isHeld = value; }, holdEngine: async time => { behind = { texts: await project(), until: Date.now() + time }; }, file: name => path.join(root, name) };
}

const SHAPE = `package demo;

interface Shape {
    int area();
    int edges();
}
`;
const CIRCLE = `package demo;

class Circle implements Shape {
    Circle() {
    }
    public int area() {
        return edges();
    }
    public int edges() {
        return 1;
    }
    /** Not used. */
    void turn() {
        int step = 1;
    }
}
`;
const USER = `package demo;

class User {
    int sum(Shape shape) {
        return shape.area();
    }
}
`;
const FILES = { 'Shape.java': SHAPE, 'Circle.java': CIRCLE, 'User.java': USER };

test('typing in a method asks the engine only for the names that stand in it', async t => {
  const { open, type, pause, fresh, askedNames } = await setup(t, { files: FILES }), circle = await open('Circle.java');
  const first = await pause(circle);
  assert.deepEqual(first, { Circle: 'no usages', 'Circle#1': 'no usages', area: '1 usage', edges: '1 usage', turn: 'no usages' });
  assert.deepEqual(askedNames(), ['Circle', 'Shape.java', 'area', 'edges', 'turn']);
  // Nothing was typed: nothing is asked.
  assert.deepEqual(await pause(circle), first);
  assert.deepEqual(askedNames(), []);
  // Fifteen pauses in a method that names nothing of the project.
  for (let turn = 0; turn < 15; turn++) { type(circle, circle.text.replace(/int step = 1.*;/, `int step = 1 ${'+ 2 '.repeat(turn + 1)};`)); assert.deepEqual(await pause(circle), first); }
  assert.deepEqual(askedNames(), []);
  // A call is a usage from the moment it is typed, and none when it is gone.
  type(circle, circle.text.replace(/int step = 1.*;/, 'int step = edges();'));
  assert.equal((await pause(circle)).edges, '2 usages');
  assert.deepEqual(askedNames(), ['Shape.java', 'edges']);
  type(circle, circle.text.replace('int step = edges();', 'int step = 1;'));
  assert.equal((await pause(circle)).edges, '1 usage');
  // Blanks and empty lines around the methods change nothing; a comment can name something.
  askedNames();
  type(circle, circle.text.replace('    public int edges', '\n\n    public int edges'));
  assert.deepEqual([await pause(circle), askedNames()], [first, []]);
  type(circle, circle.text.replace('Not used.', 'See {@link #area()}.'));
  assert.equal((await pause(circle)).area, '2 usages');
  assert.deepEqual(askedNames(), ['Shape.java', 'area']);
  assert.deepEqual(await pause(circle), await fresh(circle));
});

test('a change outside a method, and a class inside one, ask for everything again', async t => {
  const { open, type, pause, fresh, askedNames } = await setup(t, { files: FILES }), shape = await open('Shape.java'), user = await open('User.java');
  const first = await pause(shape);
  assert.deepEqual([first.Shape.includes('1 implementation'), first.area.includes('1 implementation')], [true, true]);
  await pause(user); askedNames();
  // An anonymous class in a method of another file that is not saved.
  type(user, USER.replace('return shape.area();', 'Shape other = new Shape() { public int area() { return 2; } public int edges() { return 3; } };\n        return shape.area();'));
  const more = await pause(shape);
  assert.deepEqual([more.Shape.includes('2 implementations'), more.area.includes('2 implementations')], [true, true]);
  assert.deepEqual(askedNames(), ['Circle.java', 'Shape', 'area', 'edges']);
  assert.deepEqual(more, await fresh(shape));
  type(user, USER); assert.deepEqual(await pause(shape), first);
  // Another member can give each name another meaning.
  askedNames(); type(user, USER.replace('class User {', 'class User {\n    Shape own;'));
  assert.deepEqual(await pause(shape), await fresh(shape));
  assert.deepEqual(askedNames(), ['Circle.java', 'Shape', 'area', 'edges']);
});

test('the counts are those of a fresh question after any edit', async t => {
  const { open, type, pause, fresh, asked, all } = await setup(t, { files: FILES }), circle = await open('Circle.java'), user = await open('User.java'), shape = await open('Shape.java');
  let seed = 7; const random = count => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % count; };
  const lines = ['        edges();', '        int step = area();', '        // area and edges', '        new Circle();', '        String text = "turn";', '        Runnable r = () -> turn();', '        int next = 1;', '        next++;', '        call(next);', '        for (int a : list) { next++; }',
    '        "open', '        if (step > 0) {', '        }', '    int other;', '    void turn() { }', '        /*', '        */', '        new Shape() { public int area() { return 1; } };'];
  let questions = 0;
  for (let step = 0; step < 45; step++) {
    const document = [circle, user][random(2)], rows = document.text.split('\n'), place = 3 + random(rows.length - 4);
    if (random(3) === 0 && rows.length > 10) rows.splice(place, 1); else rows.splice(place, 0, lines[random(lines.length)]);
    type(document, rows.join('\n'));
    for (const seen of [circle, shape]) {
      asked.length = 0;
      const answer = await pause(seen); questions += asked.length;
      assert.deepEqual(answer, await fresh(seen), `step ${step}\n${document.text}`);
    }
    // Back to texts that can be read.
    if (step % 5 === 4) { type(circle, CIRCLE); type(user, USER); }
  }
  assert.ok(questions < all.length, `${questions} questions instead of ${all.length}`);
});

test('a file that comes, goes, is renamed or written is counted at the next request', async t => {
  const { open, pause, fire, askedNames, file, save, type } = await setup(t, { files: FILES }), shape = await open('Shape.java');
  const uses = async () => { const { area } = await pause(shape); return area; };
  assert.equal(await uses(), '1 usage, 1 implementation');
  // Outside the app.
  await fs.writeFile(file('Square.java'), 'package demo;\n\nclass Square implements Shape {\n    public int area() {\n        return 4;\n    }\n}\n'); fire('created', fileUri(file('Square.java')));
  assert.equal(await uses(), '1 usage, 2 implementations');
  askedNames(); await uses(); assert.deepEqual(askedNames(), []);
  await fs.rename(file('Square.java'), file('Quad.java')); fire('deleted', fileUri(file('Square.java'))); fire('created', fileUri(file('Quad.java')));
  assert.equal(await uses(), '1 usage, 2 implementations'); assert.ok(askedNames().includes('Quad.java'));
  await fs.writeFile(file('Quad.java'), 'package demo;\n\nclass Quad {\n    int two(Shape shape) {\n        return shape.area() + shape.area();\n    }\n}\n'); fire('written', fileUri(file('Quad.java')));
  assert.equal(await uses(), '3 usages, 1 implementation');
  // A folder is told of alone.
  await fs.rm(file('Quad.java')); fire('deleted', fileUri(file('com.demo')));
  assert.equal(await uses(), '1 usage, 1 implementation');
  // In the app.
  await fs.writeFile(file('Extra.java'), 'package demo;\n\nclass Extra {\n    int one(Shape shape) {\n        return shape.area();\n    }\n}\n'); fire('createdFiles', { files: [fileUri(file('Extra.java'))] });
  assert.equal(await uses(), '2 usages, 1 implementation');
  await fs.rm(file('Extra.java')); fire('deletedFiles', { files: [fileUri(file('Extra.java'))] });
  assert.equal(await uses(), '1 usage, 1 implementation');
  // What a build writes, and an open file that is saved, change no count.
  askedNames(); fire('created', fileUri(path.join(file('target'), 'classes', 'demo', 'Shape.class'))); fire('written', fileUri(file('notes.txt')));
  const user = await open('User.java'); type(user, USER.replace('return shape', 'int a = 1;\n        return shape')); await uses(); askedNames();
  await save(user); await uses(); assert.deepEqual(askedNames(), []);
  // An unsaved text that is thrown away.
  type(user, USER.replace('shape.area()', 'shape.area() + shape.area()')); assert.equal(await uses(), '2 usages, 1 implementation');
  await fs.writeFile(file('User.java'), USER); user.isClosed = true; fire('closed', user);
  assert.equal(await uses(), '1 usage, 1 implementation');
  // A build file.
  askedNames(); fire('written', fileUri(file('pom.xml'))); await uses(); assert.notDeepEqual(askedNames(), []);
});

test('nothing is kept while the engine may not know of a file yet, or where the disk is not watched', async t => {
  const late = await setup(t, { files: FILES, quiet: 300 }), shape = await late.open('Shape.java');
  await late.pause(shape); late.askedNames();
  late.fire('created', fileUri(late.file('New.java')));
  await late.pause(shape); assert.notDeepEqual(late.askedNames(), []);
  await sleep(320);
  await late.pause(shape); assert.notDeepEqual(late.askedNames(), [], 'the answer from before may have been an old one');
  await late.pause(shape); assert.deepEqual(late.askedNames(), []);
  const blind = await setup(t, { files: FILES, watched: false }), other = await blind.open('Shape.java');
  await blind.pause(other); blind.askedNames();
  await blind.pause(other); assert.notDeepEqual(blind.askedNames(), []);
});

test('an answer that another file has overtaken is shown but not kept', async t => {
  const { open, type, run, pause, fresh, meet } = await setup(t, { files: FILES }), shape = await open('Shape.java'), user = await open('User.java');
  // Somebody names the interface once more in the other file while the engine looks for it, and that file is counted before it answers.
  meet(async () => { type(user, USER.replace('return', 'Shape other = shape;\n        return')); await run(COMMANDS.count, user, { line: 2 }); });
  assert.equal((await run(COMMANDS.count, shape, { line: 2 })).usages, '2 usages');
  assert.equal((await pause(shape)).Shape, '3 usages, 1 implementation');
  assert.deepEqual(await pause(shape), await fresh(shape));
});

test('a file that is not open is read again only after it has changed', async t => {
  const reads = [], { open, type, pause, file } = await setup(t, { files: FILES }), shape = await open('Shape.java');
  t.mock.method(fs, 'readFile', (name, ...rest) => { reads.push(path.basename(String(name))); return readFile(name, ...rest); });
  await pause(shape); assert.deepEqual(reads.splice(0), ['Circle.java']);
  for (let turn = 0; turn < 5; turn++) { type(shape, `${SHAPE.replace('int edges();', `int edges();\n    int more${turn}();`)}`); await pause(shape); }
  assert.deepEqual(reads, []);
  await fs.writeFile(file('Circle.java'), `// note\n${CIRCLE}`);
  type(shape, SHAPE); assert.match((await pause(shape)).Shape, /1 implementation$/);
  assert.deepEqual(reads, ['Circle.java']);
});

test('other projects are counted anew, and Git has nothing to say about them', async t => {
  const { open, pause, service, executed, askedNames, git, ran } = await setup(t, { files: FILES });
  git(['init', '-q', '-b', 'main']); git(['add', '.']); git(['commit', '-qm', 'One']);
  const shape = await open('Shape.java'), told = async () => { await sleep(480); return executed.splice(0).filter(id => id === CHANGED).length; };
  assert.equal(await told(), 1, 'the editors that are open already');
  const first = await pause(shape, { author: true }); askedNames(); ran.length = 0;
  service.changed(); service.changed();
  assert.equal(await told(), 1);
  assert.deepEqual(await pause(shape, { author: true }), first);
  assert.deepEqual([askedNames(), ran], [['Circle.java', 'Shape', 'area', 'edges'], []]);
});

test('Git is asked again only for lines that can have another author', async t => {
  const { open, type, save, run, git, ran, fire, repository, executed, askedNames, pause } = await setup(t, { files: { 'Circle.java': CIRCLE, 'Shape.java': SHAPE } });
  git(['init', '-q', '-b', 'main']); git(['add', '.']); git(['commit', '-qm', 'One']);
  await fs.writeFile(path.join(path.dirname((await open('Shape.java')).uri.fsPath), 'Circle.java'), CIRCLE.replace('int step = 1;', 'int step = 1;\n        step++;')); git(['commit', '-qam', 'Two'], 'Beta Lee');
  const circle = await open('Circle.java'), from = circle.text;
  const authors = async () => Object.fromEntries((await run(COMMANDS.declarations, circle)).items.map(item => [item.name, item.author])), asked = () => ran.splice(0).filter(name => name !== 'log');
  assert.deepEqual(await authors(), { Circle: 'Alpha Kim', area: 'Alpha Kim', edges: 'Alpha Kim', turn: 'Alpha Kim +1' });
  assert.deepEqual(asked(), ['rev-parse', 'blame']);
  // A new line: Git tells once whose lines are around it, and from then on it is only typed on.
  const typed = from.replace('step++;', 'step++;\n        int next');
  type(circle, typed); await authors(); assert.deepEqual(asked(), ['blame']);
  for (let turn = 1; turn < 8; turn++) { type(circle, typed.replace('int next', `int next = 1${' + 2'.repeat(turn)};`)); assert.equal((await authors()).turn, 'Alpha Kim +1'); }
  assert.deepEqual(asked(), ['cat-file']);
  // Undo and redo.
  const last = circle.text; type(circle, from); assert.equal((await authors()).turn, 'Alpha Kim +1'); type(circle, last); await authors(); assert.deepEqual(asked(), []);
  // More pauses in this line than answers are kept.
  for (let turn = 0; turn < 25; turn++) { type(circle, last.replace('int next =', `int next = ${turn} +`)); await authors(); }
  type(circle, last); await authors(); assert.deepEqual(asked(), []);
  // Another line, and one that the last commit has.
  type(circle, last.replace('return 1;', 'return 22;')); await authors(); assert.deepEqual(asked(), ['blame']);
  type(circle, last); await authors(); assert.deepEqual(asked(), []);
  type(circle, last.replace(/int next = .*;/, 'step++;')); await authors(); assert.deepEqual(asked(), ['blame']);
  // The saved file is read as it is on the disk, once.
  type(circle, last); await save(circle); await authors(); assert.deepEqual(asked(), ['blame']);
  await save(circle); circle.version++; await authors(); assert.deepEqual(asked(), []);
  // A commit has other authors, and no other counts.
  executed.length = 0; await pause(circle); const names = askedNames(); assert.ok(names.length > 0);
  git(['commit', '-qam', 'Three'], 'Gamma Lim'); repository.state.HEAD = { commit: 'third' }; fire('state'); await sleep(480);
  assert.deepEqual(executed.filter(id => id === CHANGED), [CHANGED]);
  assert.equal((await authors()).turn, 'Alpha Kim +2'); assert.deepEqual(asked(), ['rev-parse', 'blame']);
  await pause(circle); assert.deepEqual(askedNames(), []);
});

test('the column asks for the message of a commit once, and for nothing where Git has no lines', async t => {
  const { open, type, run, git, ran, fire, repository, root } = await setup(t, { files: { 'Circle.java': CIRCLE, 'New.java': USER } });
  const circle = await open('Circle.java'), added = await open('New.java');
  // No repository yet.
  assert.equal(await run(COMMANDS.annotate, circle), null); type(circle, `${CIRCLE}// one\n`); assert.equal(await run(COMMANDS.annotate, circle), null);
  assert.deepEqual(ran.splice(0), ['rev-parse']);
  git(['init', '-q', '-b', 'main']); git(['add', 'Circle.java']); git(['commit', '-qm', 'One\n\nIn two parts.']); fire('opened', another(repository));
  assert.deepEqual((await run(COMMANDS.annotate, circle)).commits.map(commit => commit.message), ['One\n\nIn two parts.']);
  type(circle, `${CIRCLE}// two\n// three\n`); const answer = await run(COMMANDS.annotate, circle);
  assert.deepEqual([answer.commits[0].message, answer.lines.slice(-2), path.relative(root, answer.root)], ['One\n\nIn two parts.', [-1, -1], '']);
  assert.equal(ran.splice(0).filter(name => name === 'log').length, 1);
  // A file Git does not have, until it is added.
  for (let turn = 0; turn < 5; turn++) { type(added, `${USER}// ${turn}\n`); assert.equal(await run(COMMANDS.annotate, added), null); }
  assert.deepEqual(ran.splice(0), ['blame']);
  git(['add', '-N', 'New.java']); repository.state.workingTreeChanges = [{ status: 9, uri: added.uri }]; fire('state');
  type(added, `${USER}// named\n`); assert.deepEqual((await run(COMMANDS.declarations, added)).items.map(item => item.author), ['new *', 'new *']);
  git(['rm', '-q', '--cached', 'New.java']); repository.state.workingTreeChanges = []; fire('state');
  type(added, `${USER}// taken out\n`); assert.equal(await run(COMMANDS.annotate, added), null);
  git(['add', 'New.java']); repository.state.indexChanges = [{ status: 1, uri: added.uri }]; fire('state');
  type(added, `${USER}// more\n`); assert.deepEqual((await run(COMMANDS.declarations, added)).items.map(item => item.author), ['new *', 'new *']);
});

test('without word of its commits, a repository is asked for every version of a text', async t => {
  const { open, type, run, git, ran, repository, fire, service } = await setup(t, { files: { 'Circle.java': CIRCLE } });
  git(['init', '-q', '-b', 'main']); git(['add', '.']); git(['commit', '-qm', 'One']); fire('left', another(repository));
  const circle = await open('Circle.java'); await run(COMMANDS.declarations, circle);
  type(circle, `${CIRCLE}//\n`); await run(COMMANDS.declarations, circle);
  type(circle, CIRCLE); await run(COMMANDS.declarations, circle);
  assert.equal(ran.filter(name => name === 'blame').length, 3);
  await run(COMMANDS.declarations, circle); assert.equal(ran.filter(name => name === 'blame').length, 3);
  service.changed(); await run(COMMANDS.declarations, circle); assert.equal(ran.filter(name => name === 'blame').length, 4);
});

test('a file that was changed while it was closed has the authors of the lines it has now', async t => {
  const { open, run, git, fire, documents } = await setup(t, { files: { 'Circle.java': CIRCLE } });
  git(['init', '-q', '-b', 'main']); git(['add', '.']); git(['commit', '-qm', 'One']);
  const before = await open('Circle.java'), count = CIRCLE.split('\n').length - 1;
  assert.deepEqual((await run(COMMANDS.annotate, before)).lines, Array(count).fill(0));
  before.isClosed = true; documents.length = 0; fire('closed', before);
  await fs.writeFile(before.uri.fsPath, `// one\n// two\n${CIRCLE}`); fire('written', before.uri);
  // The new document has the first version again.
  assert.deepEqual((await run(COMMANDS.annotate, await open('Circle.java'))).lines, [-1, -1, ...Array(count).fill(0)]);
});

test('only one text of a file is with Git at a time while somebody types', async t => {
  const { open, type, run, git, ran } = await setup(t, { files: { 'Circle.java': CIRCLE } });
  git(['init', '-q', '-b', 'main']); git(['add', '.']); git(['commit', '-qm', 'One']);
  const circle = await open('Circle.java'), waiting = [run(COMMANDS.declarations, circle)];
  for (let turn = 0; turn < 4; turn++) { type(circle, `${CIRCLE}// ${turn}\n${'\n'.repeat(turn)}`); waiting.push(run(COMMANDS.declarations, circle)); }
  const answers = await Promise.all(waiting);
  assert.deepEqual(answers.map(answer => answer?.items[0].author), [undefined, undefined, undefined, undefined, 'Alpha Kim']);
  assert.equal(ran.filter(name => name === 'blame').length, 2);
});

/** Waits until the workbench is told, and then asks as it does. Nothing when it isn't told in this time. */
async function screenOf({ executed, pause }, document, time) {
  for (const end = Date.now() + time; Date.now() < end;) { if (executed.includes(CHANGED)) { executed.length = 0; return pause(document); } await sleep(10); }
  return undefined;
}

test('the screen follows what happens to another file, once the engine knows of it', async t => {
  const quiet = 800, h = await setup(t, { files: FILES, quiet }), { open, fire, file, pause, fresh, executed, type, save, repository, documents, holdEngine } = h, shape = await open('Shape.java');
  const area = async (time = 4000) => (await screenOf(h, shape, time))?.area, nothing = async why => { await sleep(quiet + 600); assert.deepEqual(executed.filter(id => id === CHANGED), [], why); };
  await sleep(480); executed.length = 0; assert.equal((await pause(shape)).area, '1 usage, 1 implementation');
  const calls = count => USER.replace('shape.area()', Array(count).fill('shape.area()').join(' + '));
  // Another program writes a file that is not open. The engine reads it some time after the editor has told of it.
  await holdEngine(quiet); await fs.writeFile(file('User.java'), calls(3)); fire('written', fileUri(file('User.java')));
  assert.equal(await area(), '3 usages, 1 implementation');
  await nothing('it is told once'); assert.deepEqual(await pause(shape), await fresh(shape));
  // One comes and one goes.
  await fs.writeFile(file('Extra.java'), calls(1).replace('User', 'Extra')); fire('created', fileUri(file('Extra.java'))); assert.equal(await area(), '4 usages, 1 implementation');
  await fs.rm(file('Extra.java')); fire('deleted', fileUri(file('Extra.java'))); assert.equal(await area(), '3 usages, 1 implementation');
  // A file in another tab is written: the editor takes the text over, and it is not a change on the screen.
  const user = await open('User.java', null); const reload = text => { user.text = text; user.version++; fire('typed', { document: user, contentChanges: [{}] }); fire('written', user.uri); };
  await fs.writeFile(file('User.java'), calls(2)); reload(calls(2)); assert.equal(await area(), '2 usages, 1 implementation');
  // Text is replaced there without being saved, and thrown away.
  type(user, calls(5)); assert.equal(await area(), '5 usages, 1 implementation');
  user.isClosed = true; documents.splice(documents.indexOf(user), 1); fire('closed', user); assert.equal(await area(), '2 usages, 1 implementation');
  // A comparison shows it: the workbench follows only the editors that fill a tab.
  const compared = await open('User.java'); compared.column = undefined; type(compared, calls(4)); assert.equal(await area(), '4 usages, 1 implementation');
  // The workbench sees by itself what is typed in an editor on the screen, and saving changes no number.
  compared.column = 2; type(compared, calls(6)); await save(compared); await nothing('an editor on the screen');
  // What a build and Git write for themselves.
  for (const name of ['target/classes/demo/Shape.class', '.git/index.lock']) for (const event of ['created', 'deleted']) fire(event, fileUri(file(name)));
  fire('written', fileUri(file('notes.txt'))); fire('written', fileUri(file('target/site/app.js'))); await nothing('no source');
  // The numbers of scripts are on the screen as well.
  fire('written', fileUri(file('web/app.ts'))); assert.equal(await area(), '6 usages, 1 implementation');
  // Another branch is checked out. The authors are asked for at once, and the numbers again when the engine knows the files.
  await holdEngine(quiet + 200); await fs.writeFile(file('Extra.java'), calls(2).replace('User', 'Extra')); repository.state.HEAD = { commit: 'second' }; fire('state'); fire('created', fileUri(file('Extra.java')));
  assert.equal(await area(quiet + 100), '6 usages, 1 implementation'); assert.equal(await area(), '8 usages, 1 implementation'); await nothing('no more');
  // Nobody may tell of the files: the editor drops what is too much for it.
  repository.state.HEAD = { commit: 'third' }; fire('state'); assert.ok(await area(quiet + 100)); assert.ok(await area(), 'and once more'); await nothing('no more');
});

test('a number that the engine did not give in time is asked for again, and not for ever', async t => {
  const logged = [], h = await setup(t, { files: FILES, counting: { patience: 1200, pause: 200, output: { appendLine: line => logged.push(line) } } }), { open, file, fire, executed, run, type, busy, asked, service } = h, shape = await open('Shape.java');
  const told = async time => { for (const end = Date.now() + time; Date.now() < end; await sleep(10)) if (executed.includes(CHANGED)) { executed.length = 0; return true; } return false; };
  const count = async (line = 3) => { const found = await run(COMMANDS.count, shape, { line }); return found && [found.usages, found.inheritors].join(', '); };
  assert.equal(await told(1000), true, 'the first word'); await run(COMMANDS.declarations, shape, { author: false }); assert.equal(await count(), '1 usage, 1 implementation');
  // The text is replaced in a file behind this one while the engine has much to do: the old number would stay on the screen.
  await fs.writeFile(file('User.java'), USER.replace('shape.area()', 'shape.area() + shape.area()')); fire('written', fileUri(file('User.java'))); assert.equal(await told(1500), true);
  busy(true); assert.equal(await count(), null); assert.deepEqual(logged, ['Code vision: no number for area within 1.2 s.']); busy(false); assert.equal(await told(2000), true, 'the view asks once more');
  assert.equal(await count(), '2 usages, 1 implementation'); assert.equal(await told(900), false, 'it has its number');
  // The pause grows, and there is an end to it.
  busy(true); await service.changed(); assert.equal(await told(1500), true); const waits = [];
  for (;;) { assert.equal(await count(), null); const since = Date.now(); if (!await told(3500)) break; waits.push(Date.now() - since); }
  assert.equal(waits.length, 4); assert.ok(waits[3] > waits[0] + 800, waits.join(' '));
  busy(false); assert.equal(await count(), '2 usages, 1 implementation'); assert.equal(await told(600), false);
  // No word comes while another number is still being counted.
  busy(true); await service.changed(); assert.equal(await told(1500), true); assert.equal(await count(), null); busy('deaf'); const other = count(4); assert.equal(await told(900), false); busy(false); await other; assert.equal(await told(1500), true);
  // A text that changes is read again without one.
  assert.equal(await count(), '2 usages, 1 implementation'); busy(true); await service.changed(); assert.equal(await told(1500), true); asked.length = 0; const waiting = count(4); while (!asked.length) await sleep(5); type(shape, SHAPE + '\n'); assert.equal(await waiting, null); busy(false); assert.equal(await told(900), false);
});

test('a program that never stops to write does not keep the old numbers on the screen', async t => {
  const h = await setup(t, { files: FILES, quiet: 300, longest: 700 }), { open, fire, file, pause, executed } = h, shape = await open('Shape.java');
  await sleep(480); executed.length = 0; assert.equal((await pause(shape)).area, '1 usage, 1 implementation');
  await fs.writeFile(file('User.java'), USER.replace('shape.area()', 'shape.area() + shape.area()')); fire('written', fileUri(file('User.java')));
  const until = Date.now() + 2600, seen = []; while (Date.now() < until) { fire('written', fileUri(file('Other.java'))); const found = await screenOf(h, shape, 50); if (found) seen.push(found.area); }
  assert.ok(seen.length >= 2 && seen.length <= 4, `${seen.length} times`); assert.deepEqual([...new Set(seen)], ['2 usages, 1 implementation']);
  assert.equal((await screenOf(h, shape, 4000))?.area, '2 usages, 1 implementation', 'once more when it is over');
});

test('the last of many changes is on the screen, too, when the view was told before the engine knew of it', async t => {
  const h = await setup(t, { files: FILES, quiet: 900, longest: 1500 }), { open, fire, file, pause, executed, holdEngine } = h, shape = await open('Shape.java');
  await sleep(480); executed.length = 0; await pause(shape);
  for (const end = Date.now() + 1200; Date.now() < end; await sleep(100)) fire('written', fileUri(file('Other.java')));
  await holdEngine(900); await fs.writeFile(file('User.java'), USER.replace('shape.area()', 'shape.area() + shape.area()')); fire('written', fileUri(file('User.java')));
  const seen = []; for (let found; (found = await screenOf(h, shape, 2500));) seen.push(found.area);
  assert.deepEqual(seen, ['1 usage, 1 implementation', '2 usages, 1 implementation']);
});

test('where the editor watches not all of the project, a count lasts some seconds or is not kept at all', async t => {
  const later = clock => { clock.now += 10_000; }, clock = { now: Date.now() }; t.mock.method(Date, 'now', () => clock.now);
  const asks = async ({ pause, askedNames }, shape) => { askedNames(); await pause(shape); return askedNames().length > 0; };
  // Generated sources can stand there, and nobody tells of them.
  const part = await setup(t, { files: FILES, exclude: { '**/target/**': true } }), shape = await part.open('Shape.java'); await part.pause(shape);
  assert.equal(await asks(part, shape), false); later(clock); assert.equal(await asks(part, shape), true); assert.equal(await asks(part, shape), false);
  // Nor does anybody tell what a checkout has changed in them.
  part.repository.state.HEAD = { commit: 'second' }; part.fire('state'); assert.equal(await asks(part, shape), true);
  // Nobody has Java sources in these.
  const usual = await setup(t, { files: FILES, exclude: { '**/node_modules/**': true, '**/.git/objects/**': true } }), same = await usual.open('Shape.java'); await usual.pause(same);
  later(clock); assert.equal(await asks(usual, same), false); usual.repository.state.HEAD = { commit: 'second' }; usual.fire('state'); assert.equal(await asks(usual, same), false);
  // All of the project, and a network share.
  for (const options of [{ exclude: { '**': true } }, { folder: 'file://server/share/shop' }]) { const none = await setup(t, { files: FILES, ...options }), own = await none.open('Shape.java'); await none.pause(own); assert.equal(await asks(none, own), true, JSON.stringify(options)); }
});

test('a project that stands in a folder with the name of an output is followed like any other', async t => {
  const { open, pause, fire, askedNames, file } = await setup(t, { files: FILES, below: 'build/shop' }), shape = await open('Shape.java'); await pause(shape);
  const asksAfter = async (event, name) => { fire(event, fileUri(file(name))); askedNames(); await pause(shape); return askedNames().length > 0; };
  assert.equal(await asksAfter('deleted', 'com.demo'), true); assert.equal(await asksAfter('deleted', 'build/classes/Shape.class'), false);
});

test('a Git that has failed is asked again', async t => {
  const failures = {}, slow = () => Object.assign(Error('too slow'), { killed: true, stderr: '' }), clock = { now: Date.now() }; t.mock.method(Date, 'now', () => clock.now);
  const { open, type, run, git, ran } = await setup(t, { files: { 'Circle.java': CIRCLE, 'User.java': USER }, broken: ([name]) => failures[name]?.shift() });
  git(['init', '-q', '-b', 'main']); git(['add', '.']); git(['commit', '-qm', 'One']);
  const circle = await open('Circle.java'), user = await open('User.java'), author = async document => (await run(COMMANDS.declarations, document)).items[0].author, asked = name => ran.splice(0).filter(item => item === name).length;
  // The folder of the repository is asked for once, so that comes first.
  for (const name of ['rev-parse', 'blame']) {
    // Whoever chooses the command gets the lines at the next try, and so do the authors beside the declarations then.
    failures[name] = [slow(), slow()]; type(circle, `${circle.text}// ${name}\n`);
    assert.equal(await author(circle), '', name); assert.equal(await run(COMMANDS.annotate, circle), null, name); assert.equal(asked(name), 2);
    assert.equal((await run(COMMANDS.annotate, circle)).lines[0], 0, name); assert.equal(await author(circle), 'Alpha Kim', name); assert.equal(asked(name), 1);
    // Nobody waits for the authors: these are asked for again some time later.
    if (name === 'rev-parse') continue;
    failures[name] = [slow()]; type(circle, `${circle.text}// more\n`);
    for (let turn = 0; turn < 3; turn++) assert.equal(await author(circle), '', name); assert.equal(asked(name), 1);
    clock.now += 30_000; assert.equal(await author(circle), 'Alpha Kim', name); assert.equal(asked(name), 1);
  }
  // An answer that is too long is so each time.
  failures.blame = [1, 2].map(() => Object.assign(Error('too long'), { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER', stderr: '' }));
  assert.equal(await author(user), ''); clock.now += 60_000; assert.equal(await author(user), ''); assert.equal(asked('blame'), 1);
  assert.equal(await run(COMMANDS.annotate, user), null); assert.equal(asked('blame'), 1);
  // The lines of the last commit could not be read: they are asked for again while somebody types on.
  type(circle, circle.text.replace('int step = 1;', 'int step = 1;\n        int next')); await author(circle); asked('');
  failures['cat-file'] = [slow()];
  for (let turn = 1; turn < 5; turn++) { type(circle, circle.text.replace(/int next.*/, `int next = 1${' + 2'.repeat(turn)};`)); assert.equal(await author(circle), 'Alpha Kim'); }
  assert.deepEqual(ran.splice(0), ['cat-file', 'blame', 'cat-file']);
});

test('the names an edit can have touched', () => {
  const around = body => `class A extends B {\n    int field = 1;\n    A(int a) { super(a); }\n    int go(int a) {\n        ${body}\n    }\n    void last() { stop(); }\n}\n`;
  const touched = (before, after) => { const names = touchedNames(shapeOf(before), shapeOf(after)); return names && [...names].sort(); };
  const bodies = (before, after) => touched(around(before), around(after));
  assert.deepEqual(bodies('return 1;', 'return a.b(c);'), ['a', 'b', 'c', 'return']);
  assert.deepEqual(bodies('foo();', 'if (x) { bar(() -> { baz(); }); }'), ['bar', 'baz', 'foo', 'if', 'x']);
  assert.deepEqual(bodies('foo(', 'foo(bar'), ['bar', 'foo'], 'a bracket that is still open');
  assert.deepEqual(bodies('var record = new int[] { 1 };', 'record.run(Foo.class);'), ['Foo', 'class', 'int', 'new', 'record', 'run', 'var']);
  assert.deepEqual(touched(around('a();'), around('a();').replace(/\n {4}/g, '\n\n\t')), []);
  assert.deepEqual(touched(around('a();'), around('a();').replace('super(a)', 'super(a, b)')), ['a', 'b', 'super']);
  assert.deepEqual(touched(around('a();'), around('a();').replace('    int go', '    /** {@link Other} */\n    int go')), ['Other', 'link']);
  // More than names: a class of its own, a text or a comment without an end, another member, a head.
  for (const body of ['new Foo() { };', 'new Foo<>(a) { int b; };', 'class Own { }', 'interface Own { }', 'enum Own { }', 'record Own(int a) { }', 'foo("open);', "foo('a);", 'foo("""\n open', '/* open', '} void more() {', 'if (a) {', '}', '#', 'go() { }']) {
    assert.equal(bodies('foo();', body), undefined, body);
    assert.equal(bodies(body, 'foo();'), undefined, body);
  }
  for (const [from, to] of [['int field = 1', 'int field = 2'], ['int go(int a)', 'int go(long a)'], ['extends B', 'extends C'], ['    void last', '    @Override\n    void last'], ['void last() { stop(); }', '']]) assert.equal(touched(around('a();'), around('a();').replace(from, to)), undefined, to);
  // A letter that is written as its number.
  assert.equal(bodies('foo();', 'f\\u006fo();'), undefined);
  // Inside an anonymous class the methods have bodies of their own.
  const inner = body => `class A {\n    Runnable run = new Runnable() {\n        public void run() {\n            ${body}\n        }\n    };\n}\n`;
  assert.deepEqual(touched(inner('a();'), inner('b();')), ['a', 'b']);
});
