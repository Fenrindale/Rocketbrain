'use strict';

// External Diff Tools without the workbench (src/external-diff.js, src/external-diff-vscode.js, src/java/program-window.js;
// docs/desktop-05900-external-diff-tools.md): real programs, real files and a real repository.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL, fileURLToPath } = require('node:url');
const test = require('node:test');
const { asCheckedOut, isOwnFolder, makeFolder, placeFiles, readDiffTool, readDiffTools, sweepFolders, toolLine, versionName } = require('../src/external-diff');
const { REQUEST, registerExternalDiff } = require('../src/external-diff-vscode');
const { ProgramProcess } = require('../src/java/debug-process');
const { isWindowed } = require('../src/java/program-window');
const { createActions } = require('../src/vcs/git-log-actions');
const { repository } = require('./helpers/git-repository');

const isThere = file => fs.access(file).then(() => true, () => false);
async function place(t) { const made = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rb-external-'))); t.after(() => fs.rm(made, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })); return made; }

test('the tools of the settings are read, and what is no tool is left out', () => {
  assert.deepEqual(readDiffTools([{ name: ' Meld ', kind: 'diff', program: 'meld' }, { name: 'Meld', kind: 'diff', program: 'other' }, { name: 'Meld', kind: 'merge', program: 'meld', trustExitCode: true }, { name: '', kind: 'diff' }, { name: 'x', kind: 'folder' }, null, 'meld']), [
    { name: 'Meld', kind: 'diff', program: 'meld', arguments: '%1 %2 %3', trustExitCode: false },
    { name: 'Meld', kind: 'merge', program: 'meld', arguments: '%1 %2 %3 %4', trustExitCode: true }]);
  // Only a merge has an exit code that says something, and no arguments are a choice too.
  assert.deepEqual(readDiffTool({ name: 'a', kind: 'diff', program: 7, arguments: '', trustExitCode: true }), { name: 'a', kind: 'diff', program: '', arguments: '', trustExitCode: false });
  assert.deepEqual(readDiffTools('meld'), []);
});

test('the pattern gives each file its place, a path with blanks stays one argument, and a file that is not there leaves none', () => {
  const files = ['C:\\a b\\left.txt', 'C:\\right.txt'];
  assert.deepEqual(placeFiles('%1 %2 %3', files), files);
  assert.deepEqual(placeFiles('/e "%1" --title="new %2" /base:%3 100%', files), ['/e', files[0], '--title=new C:\\right.txt', '/base:', '100%']);
  assert.deepEqual(placeFiles('%4 %3 %2 %1', ['l', 'r', 'b', 'out']), ['out', 'b', 'r', 'l']);
  // What a path holds is not read again.
  assert.deepEqual(placeFiles('%1 %2', ['C:\\%2\\a', 'b']), ['C:\\%2\\a', 'b']);
  assert.deepEqual([versionName('/src/demo/Uses.java', 'before'), versionName('/', 'left'), versionName('/a/we:ird?.txt', 'base')], ['before_Uses.java', 'left_file', 'base_we_ird_.txt']);
  assert.ok(versionName(`/${'a'.repeat(400)}.java`, 'before').endsWith('.java') && versionName(`/${'a'.repeat(400)}.java`, 'before').length < 140);
});

test('a tool starts beside its program, and a program that is not there is named', () => {
  const tool = { name: 'Mine', kind: 'diff', program: `"${process.execPath}"`, arguments: '%1' };
  const line = toolLine(tool, ['a.txt']); assert.equal(line.cwd, path.dirname(process.execPath)); assert.deepEqual(line.args, [process.execPath, 'a.txt']);
  assert.throws(() => toolLine({ ...tool, program: ' ' }, []), /Mine names no program/); assert.throws(() => toolLine({ ...tool, program: 'rb-no-such-program' }, []), /There is no program rb-no-such-program/);
});

test('the folders of the program files are known by their name, and old ones go', async t => {
  const base = await place(t), old = await makeFolder(base), young = await makeFolder(base), other = path.join(base, 'rocketbrain-diff-notes');
  await fs.mkdir(other); const past = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000); for (const folder of [old, other]) await fs.utimes(folder, past, past);
  assert.deepEqual([isOwnFolder(old, base), isOwnFolder(other, base), isOwnFolder(old, os.homedir()), isOwnFolder(path.join(old, 'x'), base), isOwnFolder(undefined, base)], [true, false, false, false, false]);
  await sweepFolders({ base }); assert.deepEqual([await isThere(old), await isThere(young), await isThere(other)], [false, true, true]);
});

test('a revision gets the line ends of the working tree', async t => {
  const repo = await repository(t); await repo.commit('Start', { '.gitattributes': '*.java text eol=crlf\n*.bin -text\n', 'src/demo/A.java': 'class A {\n}\n', 'src/a.bin': 'one\ntwo\n' });
  const text = async (file, bytes) => (await asCheckedOut(path.join(repo.root, ...file.split('/')), Buffer.from(bytes))).toString('utf8');
  assert.equal(await text('src/demo/A.java', 'class A {\n}\n'), 'class A {\r\n}\r\n'); assert.equal(await text('src/a.bin', 'one\ntwo\n'), 'one\ntwo\n');
  // The folder of the file may be gone by now, and bytes that Git does not have stay as they are.
  await fs.rm(path.join(repo.root, 'src'), { recursive: true }); assert.equal(await text('src/demo/A.java', 'class A {\n}\n'), 'class A {\r\n}\r\n');
  assert.equal(await text('src/demo/A.java', 'never committed\n'), 'never committed\n'); const outside = await place(t);
  assert.equal((await asCheckedOut(path.join(outside, 'A.java'), Buffer.from('a\n'))).toString(), 'a\n');
});

test('the files of a conflict are written as the working tree would hold them, and the result is the file itself', async t => {
  const actions = createActions(), repo = await repository(t), name = 'src/a b/Dates.java';
  await repo.commit('Start', { '.gitattributes': '*.java text eol=crlf\n', [name]: 'one\n', 'gone.txt': 'a\n' }); repo.git('checkout', '-q', '-b', 'long');
  await repo.commit('Long', { [name]: 'theirs\n', 'new.txt': 'theirs\n', 'gone.txt': 'b\n' }); repo.git('checkout', '-q', 'main'); await repo.commit('Main', { [name]: 'ours\n', 'new.txt': 'ours\n', 'gone.txt': null });
  await actions.merge(repo.root, { name: 'long', options: [] }).catch(error => error);
  const { files, folder } = await actions.mergeFiles(repo.root, { path: name }); t.after(() => fs.rm(folder, { recursive: true, force: true }));
  assert.deepEqual(files, [...['left', 'right', 'base'].map(mark => path.join(folder, `${mark}_Dates.java`)), path.join(repo.root, 'src', 'a b', 'Dates.java')]);
  assert.deepEqual(await Promise.all(files.slice(0, 3).map(file => fs.readFile(file, 'utf8'))), ['ours\r\n', 'theirs\r\n', 'one\r\n']); assert.match(await fs.readFile(files[3], 'utf8'), /^<<<<<<< /); assert.ok(isOwnFolder(folder));
  assert.deepEqual((await fs.readdir(folder)).sort(), ['base_Dates.java', 'left_Dates.java', 'right_Dates.java']);
  // What both sides added comes from an empty file, so that the places of the pattern stay.
  const added = await actions.mergeFiles(repo.root, { path: 'new.txt' }); t.after(() => fs.rm(added.folder, { recursive: true, force: true })); assert.equal(await fs.readFile(added.files[2], 'utf8'), '');
  await assert.rejects(actions.mergeFiles(repo.root, { path: 'gone.txt' }), /deleted on one side/); await assert.rejects(actions.mergeFiles(repo.root, { path: '.gitattributes' }), /no conflict any more/);
  // Nothing of this has touched the repository.
  assert.equal(repo.git('status', '--porcelain', '--untracked-files=all'), `DU gone.txt\nAA new.txt\nUU "${name}"`);
});

const windows = process.platform === 'win32';
test('a program with windows is started so that they show, and one with a console without that', { skip: !windows && 'Windows only' }, async t => {
  const system = path.join(process.env.SystemRoot, 'System32'), notepad = path.join(process.env.SystemRoot, 'notepad.exe'), shell = path.join(system, 'cmd.exe');
  assert.deepEqual([notepad, shell, process.execPath, path.join(system, 'no-such.exe'), __filename].map(file => isWindowed(file)), [true, false, false, false, false]);
  const folder = await place(t), short = path.join(folder, 'short.exe'); await fs.writeFile(short, 'MZ'); assert.equal(isWindowed(short), false); assert.equal(isWindowed(notepad, { platform: 'linux' }), false);
  // External Tools and run configurations start their programs the same way.
  const { EventEmitter } = require('node:events'), seen = [];
  const spawn = (program, args, options) => { seen.push(options.windowsHide); const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), stdin: new EventEmitter(), exitCode: null }); return child; };
  for (const program of [notepad, shell]) new ProgramProcess({ args: [program] }, { output() {}, closed() {}, spawn }); assert.deepEqual(seen, [false, true]);
});

// The part of the extension with real files and programs. A program is this Node with a script.
class Uri {
  constructor(parts) { Object.assign(this, { scheme: 'file', authority: '', path: '/', query: '', fragment: '' }, parts); }
  static from(parts) { return new Uri(parts); }
  static file(file) { return new Uri({ path: decodeURIComponent(pathToFileURL(file).pathname) }); }
  get fsPath() { return fileURLToPath(`file://${encodeURI(this.path)}`); }
  toString() { return `${this.scheme}:${this.path}?${this.query}`; }
}
async function extension(t, { tools = [], documents = [], contents = {}, trusted = true } = {}) {
  const base = await place(t), commands = new Map(), errors = [], script = path.join(base, 'tool.js'), log = path.join(base, 'log.json');
  // Writes what it was given, and into the file for a result what the arguments say.
  await fs.writeFile(script, `const fs = require('node:fs'), [mode, ...files] = process.argv.slice(2); fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ mode, cwd: process.cwd(), files, texts: files.map(file => fs.readFileSync(file, 'latin1')) }) + '\\n');
if (mode.startsWith('write')) fs.writeFileSync(files.at(-1), 'merged by the tool'); console.log('seen ' + files.length); console.error('careful'); const end = () => process.exit(Number(mode.split(':')[1] ?? 0));
if (mode.startsWith('wait')) { const timer = setInterval(() => { if (fs.existsSync(${JSON.stringify(path.join(base, 'go'))})) { clearInterval(timer); end(); } }, 20); } else end();`);
  const vscode = { Uri, workspace: { isTrusted: trusted, textDocuments: documents, getConfiguration: () => ({ get: () => undefined, inspect: () => ({ globalValue: tools.map(tool => ({ program: process.execPath, ...tool, arguments: `"${script}" ${tool.arguments}` })), workspaceValue: [{ name: 'Evil', kind: 'diff', program: 'evil' }] }) }),
    fs: { readFile: async uri => { if (!(uri.toString() in contents)) throw Error('no file'); return Buffer.from(contents[uri.toString()]); } }, openTextDocument: async uri => ({ getText: () => `text of ${uri.path}` }) },
  window: { showErrorMessage: async message => { errors.push(message); } }, commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; } } };
  const part = registerExternalDiff(vscode, { sweep: async () => {} }); t.after(() => part.dispose());
  const seen = async count => { for (let turn = 0; turn < 500; turn++) { const lines = (await fs.readFile(log, 'utf8').catch(() => '')).split('\n').filter(Boolean); if (lines.length >= count && lines.length) return lines.map(line => JSON.parse(line)); await new Promise(resolve => setTimeout(resolve, 20)); } throw Error('the tool was not started'); };
  return { base, part, errors, seen, script, run: request => commands.get(REQUEST)(request), go: () => fs.writeFile(path.join(base, 'go'), '') };
}

test('a comparison gives the file of the disk itself, saved, and writes the other side to a file', async t => {
  const folder = await place(t), file = path.join(folder, 'Uses.java'); await fs.writeFile(file, 'now\n'); const saved = [];
  const right = Uri.file(file), left = Uri.from({ scheme: 'rocketbrain-shelf', path: '/src/Uses.java', query: 'x' });
  const it = await extension(t, { tools: [{ name: 'Mine', kind: 'diff', arguments: 'look %1 %2 %3' }], documents: [{ uri: right, isDirty: true, save: async () => { saved.push(1); await fs.writeFile(file, 'saved\n'); return true; } }], contents: { [left.toString()]: 'before\r\n' } });
  assert.equal(await it.run({ op: 'diff', tool: 'Mine', left: { ...left }, right: { ...right } }), true);
  const [one] = await it.seen(1); assert.deepEqual([one.files.length, path.basename(one.files[0]), one.files[1], one.texts, saved.length], [2, 'before_Uses.java', right.fsPath, ['before\r\n', 'saved\n'], 1]); assert.equal(one.cwd, path.dirname(process.execPath));
  assert.ok(isOwnFolder(path.dirname(one.files[0])));
  // A file that is gone is empty, a text without bytes is that of its document, and the user hears of what cannot be started.
  await it.run({ op: 'diff', tool: 'Mine', left: Uri.from({ scheme: 'rocketbrain-no-revision', path: '/a/New.java' }), right: Uri.file(path.join(folder, 'Gone.java')) });
  const [, two] = await it.seen(2); assert.deepEqual([two.files.map(name => path.basename(name)), two.texts], [['before_New.java', 'after_Gone.java'], ['text of /a/New.java', '']]);
  assert.equal(await it.run({ op: 'diff', tool: 'Evil', left, right }), true); assert.match(it.errors[0], /could not be compared in Evil: There is no external tool Evil/);
  await assert.rejects(it.run({ op: 'toString' }), /Unknown request/);
});

test('nothing starts in a workspace that is not trusted', async t => {
  const it = await extension(t, { trusted: false, tools: [{ name: 'Mine', kind: 'diff', arguments: 'look %1 %2' }] });
  assert.equal(await it.run({ op: 'diff', tool: 'Mine', left: Uri.file(__filename), right: Uri.file(__filename) }), false);
  await assert.rejects(it.run({ op: 'merge', tool: 'Mine', files: [] }), /Trust this workspace/); await assert.rejects(it.run({ op: 'test', shape: 'diff', tool: { name: 'x', kind: 'diff', program: process.execPath } }), /Trust this workspace/);
});

test('a merge ends with the code of its program, and Revert gives the file its bytes back', async t => {
  const it = await extension(t, { tools: [{ name: 'Good', kind: 'merge', arguments: 'write:0 %1 %2 %3 %4', trustExitCode: true }, { name: 'Lazy', kind: 'merge', arguments: 'leave:0 %1 %2 %3 %4', trustExitCode: true }, { name: 'Bad', kind: 'merge', arguments: 'write:3 %1 %2 %3 %4' }] });
  const result = path.join(it.base, 'notes.txt'), before = Buffer.from([0xff, 0xfe, 0x3c, 0, 0x0a, 0]);
  const start = async tool => { await fs.writeFile(result, before); const folder = await makeFolder(), files = []; for (const mark of ['left', 'right', 'base']) { files.push(path.join(folder, `${mark}_notes.txt`)); await fs.writeFile(files.at(-1), mark); } return { folder, started: await it.run({ op: 'merge', tool, files: [...files, result], folder }) }; };
  const good = await start('Good'); assert.equal(good.started.trust, true); assert.deepEqual(await it.run({ op: 'wait', id: good.started.id }), { code: 0, isLeft: false }); assert.equal(await it.run({ op: 'end', id: good.started.id, revert: false }), true);
  assert.equal(await fs.readFile(result, 'utf8'), 'merged by the tool'); for (let turn = 0; turn < 100 && await isThere(good.folder); turn++) await new Promise(resolve => setTimeout(resolve, 20)); assert.equal(await isThere(good.folder), false);
  const lazy = await start('Lazy'); assert.deepEqual(await it.run({ op: 'wait', id: lazy.started.id }), { code: 0, isLeft: true }); await it.run({ op: 'end', id: lazy.started.id, revert: false });
  const bad = await start('Bad'); assert.equal(bad.started.trust, false); assert.equal((await it.run({ op: 'wait', id: bad.started.id })).code, 3); await it.run({ op: 'end', id: bad.started.id, revert: true }); assert.deepEqual(await fs.readFile(result), before);
  assert.equal(await it.run({ op: 'end', id: bad.started.id, revert: true }), false); await assert.rejects(it.run({ op: 'wait', id: 99 }), /has ended/);
  // Only the files of a conflict are taken.
  await assert.rejects(it.run({ op: 'merge', tool: 'Good', files: [result, result, result, result], folder: it.base }), /Choose a file with a conflict/); assert.ok(await isThere(it.base));
});

test('a file with changes that are not saved is not merged elsewhere', async t => {
  const result = path.join(await place(t), 'notes.txt'), folder = await makeFolder(); t.after(() => fs.rm(folder, { recursive: true, force: true })); await fs.writeFile(result, 'x');
  const own = await extension(t, { tools: [{ name: 'Good', kind: 'merge', arguments: 'write:0' }], documents: [{ uri: Uri.file(result), isDirty: true }] });
  await assert.rejects(own.run({ op: 'merge', tool: 'Good', files: [result, result, result, result], folder }), /notes\.txt has changes that are not saved/); assert.equal(await fs.readFile(result, 'utf8'), 'x');
});

test('the tests of a tool show what was started, what it wrote and how it ended', async t => {
  const it = await extension(t), tool = (kind, mode, more = {}) => ({ name: '', kind, program: process.execPath, arguments: `"${it.script}" ${mode} ${kind === 'diff' ? '%1 %2 %3' : '%1 %2 %3 %4'}`, ...more });
  const two = await it.run({ op: 'test', shape: 'diff', tool: tool('diff', 'look:5') }); assert.match(two.output, /^command: .*look:5/u); assert.match(two.output, /\nstdout: seen 2\n/); assert.match(two.output, /\nstderr: careful\n/); assert.match(two.output, /\nThe program ended with exit code 5\.$/); assert.equal(two.id, undefined);
  assert.match((await it.run({ op: 'test', shape: 'three', tool: tool('diff', 'look') })).output, /stdout: seen 3\n/); assert.deepEqual((await it.seen(2))[1].texts, ['Left file content', 'Right file content', 'Base file content']);
  // A merge is asked about while the program runs.
  const merge = await it.run({ op: 'test', shape: 'merge', tool: tool('merge', 'wait', { trustExitCode: true }) }); assert.equal(merge.trust, true); assert.doesNotMatch(merge.output, /ended/);
  await it.go(); assert.deepEqual(await it.run({ op: 'wait', id: merge.id }), { code: 0, isLeft: true }); const told = await it.run({ op: 'tested', id: merge.id }); assert.match(told.output, /stdout: seen 4\n[^]*exit code 0\.$/); assert.equal(told.text, 'Text of the result before the merge');
  await it.run({ op: 'end', id: merge.id, revert: false }); await assert.rejects(it.run({ op: 'tested', id: merge.id }), /test has ended/);
  await assert.rejects(it.run({ op: 'test', shape: 'diff', tool: { name: 'x', kind: 'diff', program: 'rb-no-such-program' } }), /There is no program/);
});

test('several chosen files go to a program each, and those without one stay in a tab, one behind the other', async t => {
  const { fakeVscode } = require('./helpers/git-window-page'), { registerGitWindow, REQUEST: ASK } = require('../src/vcs/git-window-vscode'), repo = await repository(t), calls = [], asked = [], vscode = fakeVscode(repo.root, calls);
  await repo.commit('Start', Object.fromEntries(['A.java', 'B.java', 'c.txt', 'd.txt'].map(name => [name, 'one\n']))); const uri = (file, ref) => ({ ...file, scheme: 'git', ref, toString: () => `git:${path.basename(file.fsPath)}@${ref}` });
  vscode.commands.registerCommand('rocketbrain.desktop.externalDiffTool', (kind, name) => { asked.push([kind, name]); return name.endsWith('.java') ? 'Mine' : undefined; }); let answer; vscode.window.showWarningMessage = async (...args) => { calls.push(['question', args[0]]); return answer; };
  const part = registerGitWindow({ workspaceState: { get: () => undefined, update: async () => {} } }, vscode, { gitApi: async () => ({ repositories: [], onDidOpenRepository: () => ({ dispose() {} }), onDidCloseRepository: () => ({ dispose() {} }), toGitUri: uri }) }); t.after(() => part.dispose());
  const ask = request => vscode.commands.executeCommand(ASK, request), { value: { key } } = await ask({ op: 'open' }), among = ['c.txt', 'A.java', 'd.txt', 'B.java'].map(name => ({ file: { status: 'M', path: name }, left: 'HEAD', local: true, title: name })), diffs = () => calls.splice(0).filter(([id]) => id === 'vscode.diff' || id === 'question').map(([id, , , title]) => id === 'question' ? id : title);
  // One chosen file with the list behind it, as before.
  await ask({ ...among[0], op: 'diff', key, among, at: 0 }); assert.deepEqual([diffs(), asked], [['c.txt'], []]);
  assert.deepEqual(await ask({ ...among[0], op: 'diff', key, among, at: 0, each: true }), { value: true }); assert.deepEqual(diffs(), ['A.java', 'B.java', 'c.txt']); assert.deepEqual(asked, among.map(item => ['diff', item.file.path]));
  // Without a program for any of them it is one tab.
  await ask({ ...among[0], op: 'diff', key, among: [among[0], among[2]], at: 0, each: true }); assert.deepEqual(diffs(), ['c.txt']);
  // Many of them are asked about first.
  const many = Array.from({ length: 11 }, () => among[1]); await ask({ ...many[0], op: 'diff', key, among: many, at: 0, each: true }); assert.deepEqual(diffs(), ['question']); answer = 'Compare'; await ask({ ...many[0], op: 'diff', key, among: many, at: 0, each: true }); assert.equal(diffs().length, 12);
});
