'use strict';

// Smart completion of a value in a project whose other files are not in order: one is being written and has an error, one is not saved,
// one is very long (docs/desktop-04880-java-completion.md). The analysis is the real one, over a few files on the disk and an editor
// that is played here. The Java compiler runs only where a JDK is given; without one the test sees that the files come as far as that.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { registerJavaSourceAnalysis } = require('../src/java/source-analysis-vscode');

const config = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
class Uri {
  constructor(value) { this.value = value; this.scheme = 'file'; this.authority = this.query = this.fragment = ''; }
  get fsPath() { return fileURLToPath(this.value); }
  toString() { return this.value; }
  static parse(value) { return new Uri(value); }
  static file(value) { return new Uri(pathToFileURL(value).href); }
}
class Position { constructor(line, character) { this.line = line; this.character = character; } }

const MUG = 'package shop;\n\npublic class Mug {\n    static String label(int size) {\n        String text = "";\n        String other = |;\n        return text + other;\n    }\n}\n';

/** The project with the caret at | of Mug.java. unsaved: texts that stand in an editor only, by the names of their files. */
function project(t, { files = {}, unsaved = {}, mug = MUG, isDirty = true, javaHome = path.join(os.tmpdir(), 'rb-no-jdk') } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-values-'))), base = path.join(root, 'src'), at = name => path.join(base, 'shop', name); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(base, 'shop'), { recursive: true }); for (const [name, text] of Object.entries({ 'Mug.java': mug.replace('|', ''), ...files })) fs.writeFileSync(at(name), text);
  const caret = mug.indexOf('|'), documentOf = (name, text, isDirty) => ({ uri: Uri.file(at(name)), languageId: 'java', version: 1, isClosed: false, isDirty, text, getText() { return this.text; }, validatePosition: position => position,
    offsetAt: ({ line, character }) => text.split('\n').slice(0, line).reduce((sum, row) => sum + row.length + 1, 0) + character, positionAt: offset => { const rows = text.slice(0, offset).split('\n'); return new Position(rows.length - 1, rows.at(-1).length); } });
  const document = documentOf('Mug.java', mug.replace('|', ''), isDirty), others = Object.entries(unsaved).map(([name, text]) => documentOf(name, text, true)), folder = { uri: Uri.file(root), name: 'shop', index: 0 };
  const nothing = { dispose() {} }, rest = own => new Proxy(own, { get: (target, name) => name in target ? target[name] : name === 'then' ? undefined : () => nothing });
  const vscode = rest({ Uri, Position, CodeActionKind: Object.fromEntries(['Refactor', 'RefactorExtract', 'RefactorInline', 'RefactorRewrite', 'QuickFix', 'Source'].map(name => [name, { append: () => ({}) }])), Range: class { constructor(start, end) { this.start = start; this.end = end; } }, Selection: class {}, RelativePattern: class {}, EventEmitter: class { event = () => nothing; fire() {} dispose() {} }, env: { appName: 'Rocketbrain' }, commands: rest({}), languages: rest({}), window: rest({ activeTextEditor: undefined, visibleTextEditors: [] }),
    workspace: rest({ isTrusted: true, textDocuments: [document, ...others], workspaceFolders: [folder], getWorkspaceFolder: uri => uri.fsPath.startsWith(root) ? folder : undefined, findFiles: async () => fs.readdirSync(path.join(base, 'shop')).map(name => Uri.file(at(name))) }) });
  const own = { uri: folder.uri.toString(), name: 'shop', root, compliance: '17', sourceRoots: [{ path: base }] }, state = { state: 'running', runtimeIdentity: 'one', javaHome };
  const java = rest({ start: async () => state, getState: () => state, completionProposals: undefined, structure: rest({}), refactoring: rest({}), workbench: { getSnapshot: () => ({ projects: [own] }), refresh: async () => ({ projects: [own] }) }, requestWorkspaceCommand: async () => ({ classpaths: [], modulepaths: [] }) });
  const service = registerJavaSourceAnalysis({ storageUri: Uri.file(path.join(root, 'kept')), subscriptions: [] }, vscode, { java }); t.after(() => service.dispose());
  return { others, diagram: () => service.diagram({ uri: document.uri }), inspect: () => service.inspectExpectedCompletion({ document, position: document.positionAt(caret) }) };
}

const CUP = 'package shop;\n\nclass Cup {\n    static final String NAME = "cup";\n}\n', LONG = `package shop;\n\nclass Long {\n    // ${'long '.repeat(110000)}\n}\n`;

test('a file that is not saved, is too long or is no text does not stop the completion before the compiler', async t => {
  const reachesCompiler = /independent full JDK/u;
  await assert.rejects(project(t).inspect(), reachesCompiler);
  await assert.rejects(project(t, { files: { 'Cup.java': CUP }, unsaved: { 'Cup.java': CUP.replace('cup', 'jug') } }).inspect(), reachesCompiler, 'not saved');
  await assert.rejects(project(t, { files: { 'Long.java': LONG } }).inspect(), reachesCompiler, 'too long');
  await assert.rejects(project(t, { files: { 'Odd.java': Buffer.from([0x63, 0xff, 0xfe, 0x28]) } }).inspect(), reachesCompiler, 'no text');
  // A change of the code still needs saved files that can all be read.
  await assert.rejects(project(t, { isDirty: false, files: { 'Cup.java': CUP }, unsaved: { 'Cup.java': CUP } }).diagram(), /Save each Java source/u); await assert.rejects(project(t, { isDirty: false, files: { 'Long.java': LONG } }).diagram(), /bounded Java sources/u); await assert.rejects(project(t, { isDirty: false }).diagram(), reachesCompiler);
});

test('javac tells the type that is expected in spite of errors elsewhere', { skip: !config && 'Set ROCKETBRAIN_JAVA_TEST_CONFIG to a file with the javaHome of a JDK 25.', timeout: 180000 }, async t => {
  const { javaHome } = JSON.parse(fs.readFileSync(config, 'utf8')), broken = 'package shop;\n\nimport shop.gone.Lid;\n\nclass Pot {\n    Lid lid = new Lid(3);\n    int size() { return "none"; }\n}\n', names = async options => { const report = await project(t, { javaHome, ...options }).inspect(); return [report.expectedType, report.candidates.filter(item => item.name === 'text').length]; };
  assert.deepEqual(await names({}), ['java.lang.String', 1]);
  assert.deepEqual(await names({ files: { 'Pot.java': broken } }), ['java.lang.String', 1], 'an error in another file'); assert.deepEqual(await names({ files: { 'Pot.java': `${broken}\nclass {{ ( ` } }), ['java.lang.String', 1], 'one that is only half written');
  assert.deepEqual(await names({ files: { 'Pot.java': `package shop;\n\nclass Pot {\n${Array.from({ length: 300 }, (_, index) => `    Lid lid${index};\n`).join('')}}\n` } }), ['java.lang.String', 1], 'many errors');
  assert.deepEqual(await names({ files: { 'Long.java': LONG } }), ['java.lang.String', 1], 'a long file');
  // The text of the editor counts: only there the method takes a number.
  const cup = 'package shop;\n\nclass Cup {\n    static void pour(String name) {\n    }\n}\n', call = MUG.replace('String other = |;', 'int count = 3;\n        String other = "";\n        Cup.pour(|);');
  assert.equal((await project(t, { javaHome, mug: call, files: { 'Cup.java': cup }, unsaved: { 'Cup.java': cup.replace('String name', 'int size') } }).inspect()).expectedType, 'int');
  // An error in another member of the same file, or in its imports, says nothing of this value. One in the method of the caret does.
  assert.deepEqual(await names({ mug: MUG.replace('package shop;\n', 'package shop;\n\nimport shop.gone.Lid;\n').replace(/\}\n$/u, '\n    int size() { return "none"; }\n\n    class Inner { Lid lid; void go() { missing(); } }\n}\n') }), ['java.lang.String', 1]);
  await assert.rejects(names({ mug: MUG.replace('return text', 'missing();\n        return text') }), /^Error: Complete the surrounding Java syntax first\. Javac: cannot find symbol/u);
  const inner = MUG.replace('    static String label', '    int bad() { return "none"; }\n\n    static class Inner {\n        int worse() { return "none"; }\n\n    static String label').replace(/\}\n$/u, '}\n}\n'); assert.deepEqual(await names({ mug: inner }), ['java.lang.String', 1], 'a class within a class');
  // What javac finds only at the end counts too: a method with an exception that nobody catches is not offered.
  const load = 'package shop;\n\npublic class Mug {\n    String loadText() throws java.io.IOException { return null; }\n\n    String loadName() { return null; }\n\n    String label() {\n        String other = load|;\n        return other;\n    }\n}\n';
  assert.deepEqual((await project(t, { javaHome, mug: load, files: { 'Pot.java': broken } }).inspect()).candidates.map(item => item.name), ['loadName']);
  // An editor that goes on while the compiler works: its text is another one then.
  const moved = project(t, { javaHome, files: { 'Cup.java': cup }, unsaved: { 'Cup.java': cup } }), asked = moved.inspect(); setTimeout(() => { moved.others[0].text = cup.replace('name', 'names'); }, 500); await assert.rejects(asked, /Java source changed during analysis/u);
});
