'use strict';

// Tools > Generate Javadoc… (src/java/javadoc-reference.js): what the javadoc program is given, and what happens around it.

const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { promisify } = require('node:util');
const { ASK, COMMAND, javadocArguments, javadocOptions, javadocPlaces, registerJavadocReference } = require('../src/java/javadoc-reference');

const module_ = (name, more = {}) => ({ name, folder: path.resolve(name), sources: [{ path: `${name}/src` }, { path: `${name}/test`, test: true }], classpath: [`${name}.jar`], outputs: [`${name}/classes`], uses: [], ...more });

test('the window\'s answer is kept only as far as it is right', () => {
  const usual = javadocOptions(undefined); assert.deepEqual([usual.level, usual.index, usual.use, usual.open, usual.output], ['protected', true, false, true, '']);
  assert.deepEqual(javadocOptions({ level: 'all', index: 'no', use: true, output: 'C:/x', other: 1 }), { ...usual, use: true, output: 'C:/x' });
});

test('the options become arguments of javadoc, the locale first and the options of its JVM on the command line', () => {
  const make = more => javadocArguments({ ...javadocOptions({}), output: 'C:\\out', ...more }, { files: ['A.java'], sources: ['s1', 's2'], classpath: ['l.jar'] });
  assert.deepEqual(make({}).listed, ['-protected', '-encoding', 'UTF-8', '-charset', 'UTF-8', '-docencoding', 'UTF-8', '-d', 'C:\\out', '-splitindex', '-sourcepath', ['s1', 's2'].join(path.delimiter), '-classpath', 'l.jar', 'A.java']);
  const all = make({ locale: 'en_US', level: 'private', tree: false, bar: false, index: false, use: true, author: true, version: true, deprecated: false, heap: ' 512 ', args: '-J-Dx=1 -tag "place:a:The place:"' });
  assert.deepEqual(all.listed.slice(0, 3), ['-locale', 'en_US', '-private']); assert.deepEqual(all.listed.slice(10, 17), ['C:\\out', '-notree', '-nonavbar', '-noindex', '-use', '-author', '-version']); assert.ok(!all.listed.includes('-splitindex'));
  assert.deepEqual(all.listed.slice(17, 18), ['-nodeprecated']); assert.deepEqual(all.listed.slice(-3), ['-tag', 'place:a:The place:', 'A.java']); assert.deepEqual(all.direct.slice(-2), ['-J-Xmx512m', '-J-Dx=1']);
  assert.ok(make({ deprecatedList: false }).listed.includes('-nodeprecatedlist')); for (const heap of ['0', 'much', '-1']) assert.throws(() => make({ heap }), /megabytes/u);
});

test('sources, libraries and classes come from the module and those it uses', () => {
  const core = module_('core'), shop = module_('shop', { uses: [{ name: 'core', module: core }], classpath: ['core.jar', 'x.jar'] }), has = file => /module-info/u.test(file) ? false : file === 'x-sources.jar';
  assert.deepEqual(javadocPlaces([shop], { tests: false, libraries: false }, has), { sources: ['shop/src', 'core/src'], classpath: ['core.jar', 'x.jar'] });
  assert.deepEqual(javadocPlaces([shop], { tests: true, libraries: true }, has).sources, ['shop/src', 'shop/test', 'core/src', 'core/test', 'x-sources.jar']);
  // A module with a description of its own is known by its classes.
  assert.deepEqual(javadocPlaces([shop], { tests: false, libraries: false }, file => file === path.join('core/src', 'module-info.java')), { sources: ['shop/src'], classpath: ['core.jar', 'x.jar', 'shop/classes', 'core/classes'] });
});

const home = [process.env.ROCKETBRAIN_JAVA_HOME, process.env.JAVA_HOME].find(folder => folder && fs.existsSync(path.join(folder, 'bin', process.platform === 'win32' ? 'javadoc.exe' : 'javadoc')));
function project(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'rb-javadoc test-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const put = (name, text) => { const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
  const crate = put('src/shop/Crate.java', 'package shop;\n\n/** A crate from 한국. */\npublic class Crate {\n    /** Its lid. @return the lid */\n    public Lid lid() { return null; }\n    void inner() { }\n}\n'); put('src/shop/Lid.java', 'package shop;\n\n/** Covers a crate. */\npublic class Lid { }\n');
  put('test/shop/CrateTest.java', 'package shop;\n\n/** Looks at a crate. */\npublic class CrateTest { }\n'); put('src/module-info.java', 'module shop { exports shop; }\n'); fs.mkdirSync(path.join(root, 'classes')); return { root, crate, put };
}

// What registerJavadocReference needs of VS Code and of the Java tools. answers: what the window answers, one after the other.
function fakes({ root, crate }, answers, replies = []) {
  const Uri = { file: file => ({ scheme: 'file', fsPath: file, toString: () => `file:///${file}` }), parse: text => Uri.file(text) }, seen = { asked: [], runs: [], opened: [], errors: [], questions: [], kept: undefined }; let command;
  const all = folder => fs.readdirSync(folder, { recursive: true }).filter(name => name.endsWith('.java')).map(name => Uri.file(path.join(folder, name)));
  const vscode = { Uri, RelativePattern: class { constructor(base, pattern) { Object.assign(this, { base, pattern }); } }, env: {},
    commands: { registerCommand(name, run) { assert.equal(name, COMMAND); command = run; return { dispose() { } }; }, async executeCommand(name, value) { if (name === 'rocketbrain.editor.openInApplication') { seen.opened.push(value.fsPath); return undefined; } if (name === ASK) { seen.asked.push(value); return answers.shift(); } return name === 'rocketbrain.project.findModules' ? [{ name: 'shop', folder: root }] : undefined; } },
    window: { activeTextEditor: { document: { uri: Uri.file(crate) } }, async showErrorMessage(text) { seen.errors.push(text); }, async showWarningMessage(text, options, ...choices) { seen.questions.push([text, choices]); return replies.shift(); } },
    workspace: { isTrusted: true, name: 'shop', workspaceFolders: [{ name: 'shop', uri: Uri.file(root) }], textDocuments: [], getConfiguration: () => ({ get: (name, usual) => usual }), getWorkspaceFolder: () => ({ uri: Uri.file(root) }), async findFiles(pattern) { return pattern.pattern === '**/*.java' ? all(pattern.base.fsPath ?? pattern.base) : []; } } };
  const snapshot = { projects: [{ id: 'p', uri: 'file:///p', root, name: 'shop', jdk: home, compliance: '17', sourceRoots: [{ path: path.join(root, 'src'), scope: 'main' }, { path: path.join(root, 'test'), scope: 'test' }], outputRoots: [{ path: path.join(root, 'classes') }], libraries: [] }] };
  const java = { start: async () => undefined, workbench: { refresh: async () => snapshot, getSnapshot: () => snapshot }, projectSdks: { list: () => [], current: () => undefined }, requestWorkspaceCommand: async () => ({ classpaths: [] }),
    async runTask(program) {
      const run = { ...program, text: '' }; seen.runs.push(run);
      const finished = promisify(execFile)(program.args[0], program.args.slice(1), { cwd: program.cwd, windowsHide: true }).then(({ stdout, stderr }) => { run.text = stdout + stderr; return 0; }, error => { run.text = `${error.stdout}${error.stderr}`; return error.code; }); return { finished };
    } };
  const registered = registerJavadocReference(vscode, { java, context: { workspaceState: { get: () => seen.kept, async update(_, value) { seen.kept = value; } } } });
  return { seen, vscode, run: () => command(), dispose: () => registered.dispose() };
}

test('the documentation is written by the JDK of the project and opens when it is done', { skip: home ? false : 'no JDK', timeout: 180_000 }, async t => {
  const made = project(t), output = path.join(made.root, 'docs', 'api'), options = { ...javadocOptions({}), output };
  const { seen, run } = fakes(made, [{ ...options, scope: { kind: 'module', name: 'shop' } }, { ...options, tests: false, open: false, scope: { kind: 'file', path: made.crate, label: 'Crate.java' } }, undefined], ['Create']);
  const code = await run(); assert.equal(code, 0, seen.errors.join() || seen.runs[0]?.text); assert.deepEqual([seen.asked[0].module, seen.asked[0].place.kind, seen.asked[0].level], ['shop', 'file', 'protected']);
  assert.deepEqual(seen.questions, [['The output directory does not exist.', ['Create']]]); assert.deepEqual(seen.opened, [path.join(output, 'index.html')]); assert.equal(seen.kept.output, output);
  const page = fs.readFileSync(path.join(output, 'shop', 'Crate.html'), 'utf8'); assert.match(page, /A crate from 한국\./u); assert.match(page, /href="Lid\.html"/u); assert.ok(!page.includes('inner()')); assert.ok(fs.existsSync(path.join(output, 'shop', 'CrateTest.html'))); assert.ok(fs.existsSync(path.join(output, 'index-files')));
  assert.equal(seen.runs[0].name, 'Javadoc'); assert.ok(!fs.existsSync(seen.runs[0].args.at(-1).slice(1)), 'the file of arguments is gone');
  // One file, into the folder that is there now. The class it names is read from the sources beside it.
  fs.rmSync(path.join(output, 'shop'), { recursive: true }); fs.rmSync(path.join(made.root, 'src', 'module-info.java')); assert.equal(await run(), 0); assert.deepEqual(fs.readdirSync(path.join(output, 'shop')).filter(name => /^(?:Crate|Lid)/u.test(name)), ['Crate.html']); assert.equal(seen.opened.length, 1);
  // Rerun in the Run window writes the same pages, without the window.
  fs.rmSync(path.join(output, 'shop'), { recursive: true }); assert.equal(await seen.runs[1].again(), 0); assert.ok(fs.existsSync(path.join(output, 'shop', 'Crate.html'))); assert.equal(seen.asked.length, 2); assert.equal(await run(), undefined);
});

test('what can\'t work is said, and the window comes back as it was left', async t => {
  const made = project(t), scope = { kind: 'project' }, answer = more => ({ ...javadocOptions({}), scope, output: path.join(made.root, 'docs'), ...more });
  const { seen, run, vscode } = fakes(made, [answer({ output: 'docs' }), answer({ heap: 'big' }), answer({}), undefined], [undefined]);
  if (!home) t.diagnostic('no JDK: the last answer ends with another message'); assert.equal(await run(), undefined); assert.equal(seen.runs.length, 0); assert.equal(seen.asked.length, 4); assert.equal(seen.asked[2].heap, 'big');
  assert.match(seen.errors[0], /whole path/u); if (home) { assert.match(seen.errors[1], /megabytes/u); assert.equal(seen.errors.length, 2); assert.equal(seen.questions.length, 1); }
  vscode.workspace.isTrusted = false; await run(); assert.match(seen.errors.at(-1), /Trust this project/u);
});
