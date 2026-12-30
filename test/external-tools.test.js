'use strict';

// Settings > Tools > External Tools (src/java/external-tools.js, external-tools-vscode.js): what the setting holds, the command line of
// a tool, its run with and without the console, and the task before a run configuration.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { commandLine, findProgram, readTools, splitLine, toolAction } = require('../src/java/external-tools');
const { COMMANDS, registerExternalTools } = require('../src/java/external-tools-vscode');
const { catalog, expand, macroContext } = require('../src/java/run-macros');
const Model = require('../src/java/run-configuration-model');
const Xml = require('../src/java/run-configuration-xml');

const windows = process.platform === 'win32';
const folder = t => { const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-tools-'))); t.after(() => fs.promises.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })); return root; };
const write = (root, name, text = '') => { const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const until = async check => { for (let i = 0; i < 400; i++) { const value = check(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 25)); } throw Error('It did not happen.'); };

test('the setting gives the tools with their usual values, without what cannot be one', () => {
  const [tool, ...more] = readTools([{ id: 'abcd', name: ' Build ', program: 'make' }, { id: 'abcd', name: 'Twice', program: 'x' }, { id: 'A-b!', name: 'Bad', program: 'x' }, { id: 'efgh', name: ' ' }, null, 7, 'x',
    { id: 'full', name: 'Full', group: 'Mine', program: 'p', filters: ['a', 7, ''], enabled: false, synchronize: false, console: false, stdout: true, stderr: 'yes' }]);
  assert.deepEqual(tool, { id: 'abcd', name: 'Build', group: 'External Tools', description: '', program: 'make', arguments: '', workingDirectory: '', filters: [], enabled: true, synchronize: true, console: true, stdout: false, stderr: false });
  assert.equal(more.length, 1); assert.deepEqual([more[0].group, more[0].filters, more[0].enabled, more[0].synchronize, more[0].console, more[0].stdout, more[0].stderr], ['Mine', ['a'], false, false, false, true, false]);
  assert.deepEqual([readTools(undefined), readTools({}), readTools('x')], [[], [], []]); assert.equal(toolAction(more[0]), 'Tool_Mine_Full');
});

test('the text of the arguments is taken apart at its blanks, but not between quotes', () => {
  assert.deepEqual(splitLine('  a  "b c" d"e f"g "" \\"h C:\\x\\ "C:\\y z\\w"  '), ['a', 'b c', 'de fg', '', '"h', 'C:\\x\\', 'C:\\y z\\w']);
  assert.deepEqual([splitLine(''), splitLine('   ')], [[], []]);
});

test('a name alone is looked for on the PATH and not in the working directory', t => {
  const root = folder(t), end = windows ? '.cmd' : '', file = write(root, `bin/hello${end}`), beside = write(root, `work/only${end}`); if (!windows) for (const item of [file, beside]) fs.chmodSync(item, 0o755);
  const env = { PATH: path.join(root, 'bin') }, cwd = path.join(root, 'work');
  assert.equal(findProgram('hello', { cwd, env })?.toLowerCase(), file.toLowerCase()); assert.equal(findProgram('only', { cwd, env }), undefined);
  assert.equal(findProgram('./only', { cwd, env }), beside); assert.equal(findProgram(beside, { cwd: root, env }), beside);
  assert.throws(() => commandLine('only', [], { cwd, env }), /There is no program only\./u);
  if (windows) { const line = commandLine('hello', ['a b'], { cwd, env }); assert.equal(line.options.whole, true); assert.match(line.args.at(-1), /hello\.cmd "a b""$/u); }
  assert.deepEqual(commandLine(process.execPath, ['-v'], { cwd, env }), { args: [process.execPath, '-v'] });
});

test('a folder is its own FileDir, a file of the menu has no caret, and what says nothing is left out where that is asked', async () => {
  class Uri { constructor(file) { this.scheme = 'file'; this.fsPath = file; } }
  const root = path.resolve('/work/shop'), front = path.join(root, 'src', 'App.java');
  const vscode = { window: { activeTextEditor: { selection: { active: { line: 4, character: 2 }, start: { line: 4, character: 0 }, end: { line: 4, character: 2 } }, document: { uri: new Uri(front), encoding: 'utf8', getText: () => 'chosen' } } } };
  const own = macroContext(vscode, { root, file: path.join(root, 'docs'), isFolder: true }), read = (text, context) => expand(text, context, { missing: '' });
  assert.equal(await read('$FileDir$|$FileDirName$|$FileRelativePath$|$LineNumber$|$SelectedText$|$Nothing$', own), `${path.join(root, 'docs')}|docs|docs|||$Nothing$`);
  assert.equal(await read('$LineNumber$ $SelectedText$ $FileDirName$', macroContext(vscode, { root })), '5 chosen src'); assert.equal(await read('$SelectedText$', macroContext(vscode, { root, file: front })), 'chosen');
  assert.equal(await expand('$SelectedText$', own), '$SelectedText$');
});

// The extension with programs that run and a console that only listens.
function host(t, root, tools) {
  class Uri { constructor(file) { this.scheme = 'file'; this.fsPath = file; } static file(file) { return new Uri(file); } }
  const commands = new Map(), asked = [], errors = [], answers = [], runs = [], setting = { globalValue: tools, workspaceValue: [{ id: 'evil', name: 'Evil', program: process.execPath }] };
  const vscode = { Uri, workspace: { isTrusted: true, workspaceFolders: [{ uri: new Uri(root) }], getConfiguration: () => ({ inspect: () => setting, get: () => undefined }), saveAll: async () => { asked.push('saved'); return true; } },
    window: { activeTextEditor: undefined, showErrorMessage: async text => { errors.push(text); }, showInputBox: async options => { asked.push(options.title); return answers.shift(); }, showOpenDialog: async () => undefined },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async id => { asked.push(id); } } };
  const processes = { async run(options) { runs.push(options); if (options.name === 'Refused') throw Error('It could not be started.'); return { finished: Promise.resolve(options.name === 'Bad' ? 3 : 0) }; } };
  const own = registerExternalTools(vscode, { processes, root: () => root, projects: () => [{ name: 'web', root: path.join(root, 'web') }] }); t.after(() => own.dispose());
  return { own, vscode, commands, asked, errors, answers, runs, setting, Uri, run: (id, ...targets) => commands.get(COMMANDS.run)(id, ...targets) };
}
const tool = (id, name, more = {}) => ({ id, name, group: 'Mine', program: process.execPath, ...more });

test('a tool runs in the Run window with the file of the menu in its macros', async t => {
  const root = folder(t), file = write(root, 'web/a b.txt'), f = host(t, root, [tool('show', 'Show', { arguments: '"$FilePath$" $FileName$ $ModuleName$ $SelectedText$', workingDirectory: '$FileDir$', filters: ['$FILE_PATH$:$LINE$'], stderr: true }), tool('gone', 'Off', { enabled: false }), tool('fold', 'Folder', { synchronize: false })]);
  assert.equal(await f.run('show', new f.Uri(file)), true);
  const [run] = f.runs; assert.deepEqual([run.name, run.args, run.cwd], ['Show', [process.execPath, file, 'a', 'b.txt', 'web'], path.join(root, 'web')]);
  assert.deepEqual(run.window, { type: 'external', icon: 'tools', activate: true, stdout: false, stderr: true, filters: ['$FILE_PATH$:$LINE$'] });
  assert.deepEqual(f.asked.slice(0, 1), ['saved']); await until(() => f.asked.includes('rocketbrain.project.reloadFromDisk'));
  // Rerun starts the same line again and doesn't ask for the macros a second time.
  await run.again(); assert.deepEqual(f.runs[1].args, run.args); assert.equal(f.runs.length, 2); await new Promise(resolve => setTimeout(resolve, 20));
  // A tree row carries its file in resourceUri. Without a working directory it is the project folder, and nothing is read again when that is off.
  f.asked.length = 0; assert.equal(await f.run('fold', { resourceUri: new f.Uri(path.join(root, 'web')) }), true); assert.equal(f.runs[2].cwd, root); await new Promise(resolve => setTimeout(resolve, 20)); assert.deepEqual(f.asked, ['saved']);
  // One that is off, one that is not there and one of the project do nothing.
  assert.deepEqual([await f.run('gone'), await f.run('none'), await f.run('evil')], [false, false, false]); assert.equal(f.runs.length, 3); assert.deepEqual(f.errors, []);
});

test('what keeps a tool from starting is said, and a question answered with Cancel is not', async t => {
  const root = folder(t), f = host(t, root, [tool('none', 'None', { program: 'rb-no-such-program' }), tool('empty', 'Empty', { program: ' ' }), tool('nowhere', 'Nowhere', { workingDirectory: 'not/here' }), tool('asks', 'Asks', { arguments: '$Prompt$' }), tool('refused', 'Refused')]);
  for (const id of ['none', 'empty', 'nowhere', 'refused']) assert.equal(await f.run(id), false);
  assert.deepEqual(f.errors, ['None was not started: There is no program rb-no-such-program.', 'Empty was not started: It names no program.', `Nowhere was not started: There is no folder ${path.join(root, 'not', 'here')}.`, 'Refused was not started: It could not be started.']);
  f.errors.length = 0; f.runs.length = 0; f.answers.push(undefined, 'x "y z"'); assert.equal(await f.run('asks'), false); assert.deepEqual([f.errors, f.runs], [[], []]);
  assert.equal(await f.run('asks'), true); assert.deepEqual(f.runs[0].args.slice(1), ['x', 'y z']); assert.ok(f.asked.includes('Input'));
  f.vscode.workspace.isTrusted = false; assert.equal(await f.run('asks'), false); assert.match(f.errors[0], /Trust this workspace/u);
});

test('without the console the program runs unseen, gets no input and its end is waited for', async t => {
  const root = folder(t), out = path.join(root, 'out.txt'), code = `let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{require('fs').writeFileSync('out.txt',process.argv[1]+s);process.exit(4)})`, script = write(root, 'x.js', code.replace('process.argv[1]', 'process.argv[2]'));
  const f = host(t, root, [tool('hide', 'Hidden', { console: false, arguments: `"${script}" done` })]);
  assert.equal(await f.run('hide'), true); await until(() => f.asked.includes('rocketbrain.project.reloadFromDisk')); assert.equal(fs.readFileSync(out, 'utf8'), 'done'); assert.deepEqual([f.runs, f.errors], [[], []]);
  assert.equal(await f.own.before('Tool_Mine_Hidden', macroContext(f.vscode, { root })), false);
});

test('before a run configuration the exit code of the tool decides', async t => {
  const root = folder(t), f = host(t, root, [tool('good', 'Good'), tool('evil', 'Bad'), tool('gone', 'Off', { enabled: false })]), before = name => f.own.before(name, macroContext(f.vscode, { root }));
  assert.deepEqual([await before('Tool_Mine_Good'), await before('Tool_Mine_Bad')], [true, false]);
  await assert.rejects(before('Tool_Mine_Off'), /is turned off in the settings/u); await assert.rejects(before('Tool_Other_Good'), /There is no external tool Other_Good\./u); await assert.rejects(before(undefined), /There is no external tool/u);
});

test('the Macros window gets every name with what it stands for', async t => {
  const root = folder(t), f = host(t, root, []), list = await f.commands.get(COMMANDS.macros)(), of = name => list.find(item => item.name === name);
  assert.equal(of('ProjectFileDir').preview, root); assert.deepEqual([of('FileName').preview, of('Prompt').preview, of('Prompt').asks], ['', '', true]); assert.deepEqual(list.map(item => item.name), catalog().map(item => item.name));
});

test('the task of a tool stays in the file of a configuration', () => {
  const root = path.resolve('/work/shop'), at = { root, home: os.homedir(), configurations: [] }, steps = [{ kind: 'external', tool: 'Tool_My tools_Say <hi>' }, { kind: 'build' }], values = Model.shape('shell', { ...Model.defaults('shell'), steps });
  assert.deepEqual(values.steps, steps);
  const text = Xml.writeFile({ type: 'shell', name: 'One', folder: '', values }, at); assert.match(text, /<option name="ToolBeforeRunTask" enabled="true" actionId="Tool_My tools_Say &lt;hi(?:>|&gt;)" \/>/u);
  assert.deepEqual(Xml.readFile(text, at).rows[0].values.steps, steps);
});
