'use strict';

// Quick Definition, Quick Type Definition and Show Siblings: the rows that the extension finds for the window
// (src/java/quick-definition-vscode.js, src/java/definition-rows.js).

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { OLD } = require('../src/disk-events');
const { registerFindInFiles } = require('../src/find-in-files-vscode');
const { createJavaDocumentation } = require('../src/java/documentation-lookup-vscode');
const { COMMAND, SHOW, SIBLINGS, TYPE, placeNames, registerQuickDefinition } = require('../src/java/quick-definition-vscode');
const { calledAt, definitionAt, methodAround, placeOf } = require('../src/java/definition-rows');
const { offsetAt, pointAt } = require('../src/java/usage-target');

const FORMS = `package shop;

/** What can be drawn. */
public interface Form {
    /** How large it is. */
    @Deprecated
    double area(double scale,
                boolean isRound);

    enum Tone { LOW, MID }
}

final class Box implements Form {
    private final double side, top = 2;
    Box(double side) { this.side = side; }
    @Override public double area(double scale, boolean isRound) {
        double sum = 0,
            more = 1;
        for (String one : all) { go(one); }
        return sum;
    }
}

class Disc implements Form {
    public double area(double scale, boolean isRound) { return 3; }
}
`;

test('the lines of a definition begin below its comment', () => {
  const at = word => { const { name, kind, line, endLine } = definitionAt(FORMS, FORMS.indexOf(word)); return [name, kind, line, endLine]; };
  assert.deepEqual(at('Form {'), ['Form', 'interface', 4, 11]); assert.deepEqual(at('area(double scale,\n'), ['area(double, boolean)', 'method', 6, 8], 'with its annotation');
  assert.deepEqual(at('Tone'), ['Tone in Form', 'enum', 10, 10]); assert.deepEqual(at('Box('), ['Box(double)', 'constructor', 15, 15]); assert.deepEqual(at('top'), ['top', 'field', 14, 14]);
  // A variable shows its statement, a parameter the line it stands in.
  assert.deepEqual(at('more'), ['more', 'variable', 17, 18]); assert.deepEqual(at('scale, boolean'), ['scale', 'variable', 16, 16]); assert.deepEqual(at('one :'), ['one', 'variable', 19, 19]);
  assert.deepEqual(definitionAt(FORMS.replaceAll('\n', '\r\n'), FORMS.replaceAll('\n', '\r\n').indexOf('more')).endLine, 18); assert.equal(definitionAt('class A { String a = "x"; }', 19), undefined);
  const form = definitionAt(FORMS, FORMS.indexOf('area(')); assert.deepEqual([form.owner, form.ownerKind, form.place, form.canHaveMore], ['Form', 'interface', 'of shop', true]);
  assert.equal(definitionAt(FORMS, FORMS.indexOf('Box imp')).canHaveMore, false, 'nothing extends a final class');
});

test('classes without a name and classes within a method', () => {
  const code = 'package a;\nfinal class Out {\n    Runnable one = new Runnable() {\n        @Override\n        public void run() { }\n    };\n    void m() {\n        go();\n        class Local { void in(int a) { } }\n    }\n    enum E { A { int v() { return 1; } } }\n}\n';
  const at = (word, from = 0) => { const { name, owner, kind, line, endLine, canHaveMore } = definitionAt(code, code.indexOf(word, code.indexOf(from))); return [name, owner, kind, line, endLine, canHaveMore]; };
  assert.deepEqual(at('Runnable() {'), ['Anonymous in Out', 'Anonymous in Out', 'class', 3, 6, false]); assert.deepEqual(at('run()'), ['run()', 'Anonymous in Out', 'method', 4, 5, false]);
  assert.deepEqual(at('Local {'), ['Local in Out', 'Local in Out', 'class', 9, 9, true], 'it is not final because the class around it is'); assert.deepEqual(at('in(int'), ['in(int)', 'Local in Out', 'method', 9, 9, true]);
  assert.deepEqual(at('v() {'), ['v()', 'A in E in Out', 'method', 11, 11, false]);
});

test('a method of a library is found by its name and the number of its values', () => {
  const code = 'class A { void m() { list.add(1, two(3)); list.add(4); } }', library = 'package u; public class L<E> { public boolean add(E e) { } public void add(int index, E e) { } public void set(int... all) { } }';
  assert.deepEqual(calledAt(code, code.indexOf('add(1') + 2), { name: 'add', count: 2 }); assert.deepEqual(calledAt(code, code.indexOf('add(4')), { name: 'add', count: 1 });
  assert.equal(placeOf(library, { name: 'add', count: 2 }), library.indexOf('add(int')); assert.equal(placeOf(library, { name: 'add', count: 1 }), library.indexOf('add(E')); assert.equal(placeOf(library, { name: 'set', count: 5 }), library.indexOf('set('));
  assert.equal(placeOf(library, { name: 'add', count: 7 }), library.indexOf('add(E')); assert.equal(placeOf(library, { name: 'no', count: 0 }), undefined);
  assert.equal(methodAround(FORMS, FORMS.indexOf('go(one)')), FORMS.indexOf('area(double scale, boolean')); assert.equal(methodAround(FORMS, FORMS.indexOf('Tone')), undefined);
});

const FILE = 'file:///d%3A/shop/src/shop/Form.java', LIBRARY = 'jdt://contents/java.base/java.util/List.class?=shop';
const LIST = 'package java.util;\npublic interface List<E> {\n    boolean add(E e);\n}\n';
function harness(answers, { text = FORMS, at = text.indexOf('area(double scale,\n'), show } = {}) {
  const calls = [], asked = [], messages = [], commands = new Map(), texts = { [FILE]: text, [LIBRARY]: LIST };
  const uriOf = value => { const url = new URL(value); return { scheme: url.protocol.slice(0, -1), authority: url.host, path: decodeURIComponent(url.pathname), query: url.search.slice(1), fragment: '', fsPath: decodeURIComponent(url.pathname).slice(1).replaceAll('/', '\\'), toString: () => value }; };
  const documentOf = value => ({ uri: uriOf(value), languageId: 'java', version: 1, isClosed: false, getText: () => texts[value], offsetAt: point => offsetAt(texts[value], point) });
  const position = point => ({ ...point, isEqual: other => other.line === point.line && other.character === point.character }), document = documentOf(FILE), editor = { document, selection: { active: position(pointAt(text, at)) } };
  const range = (value, word) => { const start = pointAt(texts[value], word ? texts[value].indexOf(word) : 0); return { uri: value, range: { start, end: start } }; };
  const vscode = {
    Uri: { parse: uriOf }, CancellationTokenSource: class { token = {}; cancel() {} dispose() {} },
    workspace: { isTrusted: true, textDocuments: [document], getWorkspaceFolder: uri => uri.scheme === 'file' ? { name: 'shop', uri: uriOf('file:///d%3A/shop') } : undefined, openTextDocument: async uri => documentOf(String(uri)) },
    window: { activeTextEditor: editor, showErrorMessage: message => { messages.push(message); } },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; },
      executeCommand: async (id, ...args) => { if (id === 'rocketbrain.project.findModules') return [{ name: 'shop-app', folder: 'd:\\shop' }]; calls.push([id, ...args]); if (id === SHOW) return show?.(); } },
  };
  const java = { navigationLocations: async (relation, { textDocument, position }) => { asked.push([relation, textDocument.uri === FILE ? 'own' : 'library', `${position.line}:${position.character}`]); return answers(relation, range, textDocument.uri); },
    workbench: { getSnapshot: () => ({ projects: [{ root: 'd:\\shop', jdk: 'c:\\jdk', libraries: [] }] }) }, projectSdks: { list: () => [{ name: '21', path: 'c:\\jdk' }], current: () => undefined } };
  const registration = registerQuickDefinition(vscode, { java }); return { vscode, editor, calls, asked, messages, position, registration, commands, run: (id = COMMAND) => commands.get(id)() };
}

test('a method of an interface comes with what implements it', async () => {
  const fixture = harness((relation, range) => relation === 'declaration' ? range(FILE, 'area(double scale,\n') : [range(FILE, 'area(double scale, boolean isRound) {\n'), range(FILE, 'area(double scale, boolean isRound) { return'), range(FILE, 'area(double scale,\n')]);
  assert.deepEqual(await fixture.run(), { status: 'shown', definitionCount: 3 }); const [[id, rows]] = fixture.calls; assert.equal(id, SHOW);
  assert.deepEqual(rows.map(({ owner, detail, name, line, endLine, where, isLibrary }) => [owner, detail, name, line, endLine, where, isLibrary]), [
    ['Form', 'of shop', 'area(double, boolean)', 6, 8, 'shop-app', false], ['Box', 'of shop', 'area(double, boolean)', 16, 21, 'shop-app', false], ['Disc', 'of shop', 'area(double, boolean)', 25, 25, 'shop-app', false]]);
  assert.deepEqual(rows[1].at, { line: 16, column: 29 }); assert.deepEqual(fixture.messages, []); fixture.registration.dispose(); assert.equal(fixture.commands.size, 0);
});

test('a library method is looked up by its name', async () => {
  const text = 'package shop; class A { void m(java.util.List<String> all) { all.add("x"); } }', fixture = harness((relation, range) => relation === 'declaration' ? range(LIBRARY) : [], { text, at: text.indexOf('add(') });
  assert.deepEqual(await fixture.run(), { status: 'shown', definitionCount: 1 }); const [row] = fixture.calls[0][1];
  assert.deepEqual([row.name, row.owner, row.detail, row.line, row.endLine, row.where, row.isLibrary], ['add(E)', 'List', 'of java.util', 3, 3, '< 21 >', true]); assert.deepEqual(fixture.asked.at(-1), ['implementation', 'library', '2:12']);
});

test('Quick Type Definition shows the type only', async () => {
  const fixture = harness((relation, range) => relation === 'type' ? [range(FILE, 'Form {')] : assert.fail(relation)); assert.deepEqual(await fixture.run(TYPE), { status: 'shown', definitionCount: 1 });
  assert.deepEqual(fixture.calls[0][1].map(({ name, kind, line, endLine }) => [name, kind, line, endLine]), [['Form', 'interface', 4, 11]]);
});

test('Show Siblings lists the classes that have the method', async () => {
  const answers = (relation, range, uri) => relation === 'super' ? fixture.asked.filter(([name]) => name === 'super').length === 1 ? range(FILE, 'area(double scale,\n') : [] : relation === 'implementation' ? [range(FILE, 'area(double scale, boolean isRound) {\n'), range(FILE, 'area(double scale, boolean isRound) { return')] : assert.fail(relation + uri);
  let fixture = harness(answers, { at: FORMS.indexOf('return sum') }); assert.deepEqual(await fixture.run(SIBLINGS), { status: 'shown', definitionCount: 2 }, 'from inside the method, too');
  assert.deepEqual(fixture.calls[0][1].map(({ name, kind, line, endLine }) => [name, kind, line, endLine]), [['Box', 'class', 13, 22], ['Disc', 'class', 24, 26]]);
  // Neither the first declaration nor a class has any.
  fixture = harness(() => []); assert.deepEqual(await fixture.run(SIBLINGS), { status: 'no-definition' }); fixture = harness(() => [], { at: FORMS.indexOf('Box imp') }); assert.deepEqual(await fixture.run(SIBLINGS), { status: 'no-definition' }); assert.deepEqual(fixture.calls, []);
});

test('nothing opens without a definition, after a change, or for other files', async () => {
  let fixture = harness(() => []); assert.deepEqual(await fixture.run(), { status: 'no-definition' }); assert.deepEqual([fixture.calls, fixture.messages], [[], []]);
  fixture.vscode.workspace.isTrusted = false; assert.deepEqual(await fixture.run(), { status: 'unavailable' }); fixture.vscode.workspace.isTrusted = true; fixture.editor.document.languageId = 'sql'; assert.deepEqual(await fixture.run(), { status: 'unavailable' });
  let resume; fixture = harness((_relation, range) => new Promise(resolve => { resume = () => resolve(range(FILE, 'Form {')); })); const pending = fixture.run(); while (!resume) await new Promise(setImmediate); fixture.editor.selection.active = fixture.position({ line: 0, character: 1 }); resume();
  assert.deepEqual(await pending, { status: 'stale' }); assert.deepEqual(fixture.calls, []);
  fixture = harness(() => { throw Error('language server unavailable'); }); assert.deepEqual(await fixture.run(), { status: 'error' }); assert.match(fixture.messages[0], /language server unavailable/);
});

test("without the window the editor's own view opens", async () => {
  const fixture = harness((_relation, range) => range(FILE, 'Form {'), { show: () => { throw Error(`command '${SHOW}' not found`); } }); await fixture.run(TYPE); assert.equal(fixture.calls.at(-1)[0], 'editor.action.peekTypeDefinition');
});

// While the documentation follows the caret, the place of what it stands on is named again and again (src/java/documentation-lookup-vscode.js).
// Here with the command that finds the modules as it is, over a project whose files are a list.
function caretProject({ watched = true } = {}) {
  const event = () => { const all = new Set(); return { on: run => { all.add(run); return { dispose: () => all.delete(run) }; }, fire: value => { for (const run of [...all]) run(value); }, get count() { return all.size; } }; };
  const events = Object.fromEntries(['onDidCreateFiles', 'onDidDeleteFiles', 'onDidRenameFiles', 'onDidChangeWorkspaceFolders', 'onDidChangeConfiguration', 'onDidCreate', 'onDidDelete', 'onDidChange'].map(name => [name, event()]));
  const root = path.join(path.parse(process.cwd()).root, 'work', 'shop'), at = file => path.join(root, ...file.split('/')), uriOf = file => ({ scheme: 'file', authority: '', path: file.replaceAll('\\', '/'), fsPath: file, toString: () => `file:///${file.replaceAll('\\', '/')}` });
  const disk = new Set(['pom.xml', 'src/A.java'].map(at)), count = { searches: 0, asked: 0, jdks: 0, projects: 0 }, commands = new Map(), folder = { name: 'shop', uri: uriOf(root) };
  const text = `package shop;\nclass A {\n    void go() {\n${'        int step = 1;\n'.repeat(3)}    }\n}\n`, document = { uri: uriOf(at('src/A.java')), languageId: 'java', version: 1, isClosed: false, getText: () => text, offsetAt: point => offsetAt(text, point), positionAt: offset => pointAt(text, offset) };
  const vscode = { Position: class { constructor(line, character) { Object.assign(this, { line, character }); } }, Uri: { parse: uriOf }, CancellationTokenSource: class { token = {}; cancel() {} dispose() {} },
    workspace: { isTrusted: true, workspaceFolders: [folder], textDocuments: [document], getWorkspaceFolder: () => folder, openTextDocument: async () => document,
      findFiles: async () => { count.searches++; return [...disk].filter(file => /(?:pom\.xml|build\.gradle(?:\.kts)?|\.iml)$/u.test(file) && !/[\\/](?:target|\.git)[\\/]/u.test(path.relative(root, file))).map(uriOf); },
      ...Object.fromEntries(Object.entries(events).slice(0, 5).map(([name, { on }]) => [name, on])), ...watched && { createFileSystemWatcher: () => ({ onDidCreate: events.onDidCreate.on, onDidDelete: events.onDidDelete.on, onDidChange: events.onDidChange.on, dispose() {} }) } },
    window: { tabGroups: { all: [] } }, commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async (id, ...args) => { if (id === 'rocketbrain.project.findModules') count.asked++; if (!commands.has(id)) throw Error(`command '${id}' not found`); return commands.get(id)(...args); } } };
  const java = { navigationLocations: async () => null, workbench: { getSnapshot: () => { count.projects++; return { projects: [{ root, jdk: at('jdk'), libraries: [{ path: at('lib/tools-2.jar') }] }] }; } }, projectSdks: { list: () => { count.jdks++; return [{ name: '21', path: at('jdk') }]; }, current: () => '' } };
  const context = { subscriptions: [] }, register = () => registerFindInFiles(context, vscode, { project: { availableSourceRoots: async () => [] }, projectView: {}, getMode: () => 'java' });
  const registration = registerQuickDefinition(vscode, { java }), lookup = createJavaDocumentation(vscode, { java, readHover: async () => undefined, request: async () => [] });
  const place = async (word = 'go') => { const page = await lookup.pageAt(document, document.positionAt(text.indexOf(word))); return page.place?.text; }, named = async file => (await placeNames(vscode, java))(uriOf(at(file)), document.uri).where;
  return { vscode, java, events, disk, at, uriOf, count, register, registration, place, named, folder, document, close() { registration.dispose(); lookup.dispose(); for (const item of context.subscriptions) item.dispose(); } };
}

test('the caret that rests on one name after another searches the folders once', async () => {
  const { register, place, named, count, java, vscode, close } = caretProject(); register();
  for (let step = 0; step < 15; step++) assert.equal(await place(step % 2 ? 'go' : 'A {'), 'shop');
  assert.deepEqual(count, { searches: 1, asked: 1, jdks: 0, projects: 0 }, 'and looks for no JDK to name a file of the project');
  // A class of a JDK or of a library is named by them.
  const names = await placeNames(vscode, java); assert.deepEqual([names({ scheme: 'jdt', path: '/java.base/java.util/List.class' }).where, names({ scheme: 'jdt', path: '/java.sql/java.sql/Date.class' }).where, names({ scheme: 'jdt', path: '/tools-2.jar/tools/One.class' }).where], ['< 21 >', '< 21 >', 'tools-2.jar']);
  assert.deepEqual([count.jdks, count.projects, count.searches], [1, 1, 1]); assert.equal(await named('src/B.java'), 'shop'); close();
});

test('a module that came or went is named at the next question, however it came', async () => {
  const project = caretProject(), { register, named, count, disk, at, uriOf, events, folder } = project; register(); assert.equal(await named('api/src/B.java'), 'shop');
  const uris = (...files) => files.map(file => uriOf(at(file))), watched = (name, file) => events[name].fire(uriOf(at(file)));
  disk.add(at('api/pom.xml')); events.onDidCreateFiles.fire({ files: uris('api/pom.xml') }); assert.equal(await named('api/src/B.java'), 'api', 'made in the app');
  disk.delete(at('api/pom.xml')); disk.add(at('web/pom.xml')); events.onDidRenameFiles.fire({ files: [{ oldUri: uriOf(at('api')), newUri: uriOf(at('web')) }] }); assert.deepEqual([await named('web/B.java'), await named('api/B.java')], ['web', 'shop'], 'its folder got another name');
  disk.delete(at('web/pom.xml')); events.onDidDeleteFiles.fire({ files: uris('web') }); assert.equal(await named('web/B.java'), 'shop'); disk.add(at('core/core-app.iml')); watched('onDidCreate', 'core'); assert.equal(await named('core/B.java'), 'core-app', 'another program put a folder there');
  disk.delete(at('core/core-app.iml')); watched('onDidDelete', 'core'); assert.equal(await named('core/B.java'), 'shop'); folder.name = 'store'; events.onDidChangeWorkspaceFolders.fire({}); assert.equal(await named('B.java'), 'store');
  const before = { ...count }; for (const file of ['target/classes/A.class', '.git/index.lock', 'api/target/pom.xml']) { watched('onDidCreate', file); watched('onDidDelete', file); } watched('onDidChange', 'src/A.java'); assert.equal(await named('B.java'), 'store'); assert.deepEqual(count, before, 'a build and Git write where no module is looked for');
  events.onDidChangeConfiguration.fire({ affectsConfiguration: () => true }); await named('B.java'); assert.equal(count.searches, before.searches + 1, 'a setting can leave out folders');
  project.close(); for (const [name, { count: listening }] of Object.entries(events)) assert.equal(listening, 0, name);
});

test('a module that nobody told of has its name some seconds later', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() }); const project = caretProject(), { register, named, disk, at } = project; register(); await named('far/B.java'); disk.add(at('far/pom.xml')); assert.equal(await named('far/B.java'), 'shop');
  // Both this list and the one it is made of are some seconds old before they are looked at again.
  for (let turn = 0; turn < 2; turn++) { t.mock.timers.tick(OLD); await named('far/B.java'); await new Promise(setImmediate); } assert.equal(await named('far/B.java'), 'far'); project.close();
});

test('no list is kept that is none, or that nobody can say is old', async () => {
  let project = caretProject(); assert.equal(await project.named('api/B.java'), 'shop', 'the name of the folder while the command is not there'); project.disk.add(project.at('api/pom.xml')); project.register(); assert.equal(await project.named('api/B.java'), 'api'); project.close();
  project = caretProject({ watched: false }); project.register(); await project.named('api/B.java'); project.disk.add(project.at('api/pom.xml')); assert.equal(await project.named('api/B.java'), 'api'); project.close();
});
