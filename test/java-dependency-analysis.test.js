'use strict';

// Analyze Dependencies… and its sisters in the extension (src/java/dependency-*.js). The tests that read sources need a JDK 18 or later
// in JAVA_HOME; the others work with a stand-in for the reader.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { COMMANDS, registerDependencyAnalysis } = require('../src/java/dependency-analysis');
const { readDependencies, readFacts } = require('../src/java/dependency-reader');
const { createDependencies, cyclesOf, exportText, illegalLinks, moduleLinks, packageCycles, shortestWay } = require('../src/java/dependency-report');

const home = process.env.JAVA_HOME, level = home && Number(/JAVA_VERSION="(\d+)/u.exec((() => { try { return fs.readFileSync(path.join(home, 'release'), 'utf8'); } catch { return ''; } })())?.[1]);
const withJdk = { skip: level >= 18 ? false : 'no JDK 18 or later in JAVA_HOME', timeout: 120_000 };
const files = {
  'app/src/main/java/shop/Shelf.java': `package shop;

import static java.util.Locale.ENGLISH;

import java.util.*;
import shop.box.Crate;

@Deprecated
public class Shelf extends Crate implements Comparable<Shelf> {
    static final String WORD = String.valueOf(2);
    Map.Entry<String, Integer> pair;
    Object word = ENGLISH;

    public int compareTo(Shelf other) { return Math.max(1, 2); }

    String say() {
        var names = new ArrayList<String>();
        System.out.println(java.io.File.separator.length());
        return lid().toString().trim();
    }
}
`,
  'app/src/main/java/shop/box/Crate.java': 'package shop.box;\n\npublic class Crate {\n    protected shop.box.Lid lid() { return null; }\n}\n',
  'app/src/main/java/shop/box/Lid.java': 'package shop.box;\n\npublic interface Lid {\n    shop.Shelf above();\n}\n',
  'app/src/test/java/shop/ShelfTest.java': 'package shop;\n\nclass ShelfTest {\n    Shelf one = new Shelf();\n}\n',
  'app/src/main/java/module-info.java': 'module app {\n}\n', 'app/notes.txt': 'text\n', 'pom.xml': '<project/>\n',
};

function project(t, more = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-dep-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries({ ...files, ...more })) { fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); fs.writeFileSync(path.join(root, name), text); }
  return { root, at: name => path.join(root, ...name.split('/')) };
}
const uri = file => ({ scheme: 'file', authority: '', fsPath: file, toString: () => pathToFileURL(file).href });
/** The parts of VS Code and of the Java engine that the analysis uses. */
function world(t, { answer, read, more, settings = {}, changed = [], scopes = [] } = {}) {
  const { root, at } = project(t, more), commands = new Map(), calls = [], problems = [], said = [], opened = [], app = at('app'), documents = [];
  const everything = folder => fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(item => item.isFile()).map(item => path.join(item.parentPath ?? item.path, item.name));
  const answers = { 'rocketbrain.project.findModules': () => [{ name: 'shop', folder: root }, { name: 'app', folder: app }], 'rocketbrain.project.findScopes': () => [{ id: 'project', label: 'Project Files' }, ...scopes],
    'rocketbrain.project.findScope': ({ id, files: list }) => list ? list.filter(file => file.includes('box')) : id === 'changes' || id === 'changed' ? { files: changed.map(at) } : id.startsWith('named:') ? { filter: true } : {},
    'rocketbrain.desktop.dependencies.ask': value => typeof answer === 'function' ? answer(value, at) : answer };
  const vscode = { Uri: { file: uri, parse: text => uri(fileURLToPath(text)) }, ProgressLocation: { Notification: 15 }, ConfigurationTarget: { Workspace: 2 }, RelativePattern: class { constructor(base, pattern) { this.base = base.fsPath; this.pattern = pattern; } },
    workspace: { isTrusted: true, name: 'shop', workspaceFolders: [{ name: 'shop', uri: uri(root) }], textDocuments: documents, openTextDocument: async value => ({ uri: value }),
      findFiles: async ({ base, pattern }) => everything(base).filter(file => pattern === '**/*' || file.endsWith('.java')).map(uri), getConfiguration: () => ({ get: name => settings[name], update: async (name, value, where) => { settings[name] = value; calls.push(['saved', value, where]); } }) },
    window: { activeTextEditor: undefined, withProgress: (_options, run) => run({ report() {} }, { onCancellationRequested: () => ({ dispose() {} }) }), showErrorMessage: text => { problems.push(text); }, showTextDocument: async document => { opened.push(path.relative(root, document.uri.fsPath).replaceAll('\\', '/')); } },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async (id, value) => { if (answers[id]) return answers[id](value); calls.push([id, value]); return undefined; } } };
  const sources = [['app/src/main/java', 'main'], ['app/src/test/java', 'test']].map(([name, scope]) => ({ path: at(name), scope }));
  const java = { getState: () => ({}), start: async () => {}, projectSdks: { list: () => [{ name: '20', path: home ?? root }], current: () => home ?? root }, requestWorkspaceCommand: async () => ({ classpaths: [] }),
    workbench: { refresh: async () => ({ projects: [{ id: 'p0', root, name: 'shop', buildOnly: true, uri: 'x', sourceRoots: [], libraries: [], outputRoots: [] }, { id: 'p1', root: app, name: 'app', uri: 'y', jdk: home, sourceRoots: sources, libraries: [], outputRoots: [{ path: at('app/target/classes') }] }] }), getSnapshot: () => ({ projects: [] }) } };
  const git = { inspectRepository: async folder => ({ root: folder }), observeChanges: async () => ({ changes: changed }) };
  const part = registerDependencyAnalysis({ subscriptions: [] }, vscode, { java, git, home: () => home, output: { appendLine: text => said.push(text) }, ...read ? { read } : {} });
  const act = value => commands.get(COMMANDS.act)(value), shown = () => calls.filter(([id]) => id === 'rocketbrain.desktop.dependencies.show').at(-1)?.[1];
  return { root, at, commands, calls, problems, said, opened, settings, vscode, documents, part, act, shown, run: (kind, file) => commands.get(COMMANDS[kind])(file && { resourceUri: uri(at(file)) }) };
}
const named = report => ({ left: report.left.map(number => report.nodes[number].name), links: report.links.map(pair => pair.map(number => report.nodes[number].name).join(' > ')).sort() });

test('ways, circles and rules are found in who uses whom', () => {
  const next = { a: ['b'], b: ['c', 'd'], c: ['a'], d: [] }, way = name => next[name];
  assert.deepEqual(shortestWay(way, ['a'], 'd'), ['a', 'b', 'd']); assert.equal(shortestWay(way, ['d'], 'a'), undefined); assert.deepEqual(cyclesOf(way, 'a'), [['a', 'b', 'c']]); assert.deepEqual(cyclesOf(way, 'd'), []);
  const facts = createDependencies(), place = (name, pack) => facts.node(name, () => ({ name, path: `/work/${name}`, package: pack })), [one, two, three] = [place('One.java', 'x'), place('Two.java', 'y'), place('Three.java', 'y')], library = facts.node('jrt:/L.class', () => ({ name: 'L.java', package: 'java.l', library: '< 20 >', address: 'jrt:/L.class' }));
  facts.use(one, two, { start: 1, end: 2, kind: 'import' }); facts.use(two, one, { start: 1, end: 2, kind: 'type' }); facts.use(three, library, { start: 5, end: 6, kind: 'member' }); facts.use(one, one, { start: 1, end: 2, kind: 'type' });
  assert.deepEqual(packageCycles(facts, [one, two, three]), [{ name: 'x', cycles: [[{ name: 'x', files: [one] }, { name: 'y', files: [two] }]] }, { name: 'y', cycles: [[{ name: 'y', files: [two] }, { name: 'x', files: [one] }]] }]);
  const holds = (scope, node) => scope === 'all' || node.package === scope, broken = (rules, skipImports) => illegalLinks(facts, { rules, skipImports }, holds);
  assert.deepEqual(broken([{ deny: true, of: 'y', in: 'x' }]), [[one, two]]); assert.deepEqual(broken([{ deny: true, of: 'y', in: 'x' }], true), [], 'only an import'); assert.deepEqual(broken([{ deny: false, of: 'java.l', in: 'x' }]), [[three, library]]); assert.deepEqual(broken([]), []);
  assert.equal(exportText(facts, [one, two, three], { folder: '/work' }), ['<root isBackward="false">', '  <file path="$PROJECT_DIR$/One.java">', '    <dependency path="$PROJECT_DIR$/Two.java" />', '  </file>', '  <file path="$PROJECT_DIR$/Two.java">', '    <dependency path="$PROJECT_DIR$/One.java" />', '  </file>',
    '  <file path="$PROJECT_DIR$/Three.java">', '    <dependency path="jrt:/L.class" />', '  </file>', '</root>'].join('\n'));
  assert.ok(exportText(facts, [library], { isBackward: true, folder: '/work' }).includes('<file path="jrt:/L.class">\n    <dependency path="$PROJECT_DIR$/Three.java" />'));
  const modules = moduleLinks([{ name: 'a', folder: '/a', uses: [{ name: 'b' }, { name: 'gone' }] }, { name: 'b', folder: '/b', uses: [{ name: 'a', test: true }] }]);
  assert.deepEqual(modules, [{ name: 'a', folder: '/a', uses: [{ name: 'b' }], cycles: [], testCycles: [['a', 'b']] }, { name: 'b', folder: '/b', uses: [{ name: 'a', test: true }], cycles: [], testCycles: [['b', 'a']] }]);
  assert.throws(() => readFacts('file\t0\ta\tclass\tpublic\n'), /ended before/u);
});

test('the compiler says which files a source uses, and where', withJdk, async t => {
  const { at } = project(t), names = ['app/src/main/java/shop/Shelf.java', 'app/src/main/java/shop/box/Crate.java', 'app/src/main/java/module-info.java', 'app/src/test/java/shop/ShelfTest.java'], modules = [{ sources: [at('app/src/main/java'), at('app/src/test/java')], classpath: [], files: names.map((name, number) => ({ number, path: at(name) })) }];
  const found = await readDependencies(modules, { home }), text = files[names[0]], lines = {};
  for (const { file, target, start, kind } of found.uses) if (file === 0) (lines[found.targets[target].name] ??= []).push(`${text.slice(0, start).split('\n').length}${kind[0]}`);
  // The plain names that only lead to something are left out (System, File), a call uses the type it answers as well, and "import a.*" counts for nothing.
  assert.deepEqual(lines, { 'Locale': ['3i', '12m'], 'Crate.java': ['6i', '9t', '19m'], Deprecated: ['8t'], Comparable: ['9t'], String: ['10t', '10m', '10m', '11t', '16t', '17t', '18m', '19m', '19m', '19m'], Map: ['11t'], Integer: ['11t'], Object: ['12t', '19m'], Math: ['14m'], ArrayList: ['17t'], PrintStream: ['18m'], 'Lid.java': ['19m'] });
  assert.deepEqual([...found.files].map(([number, item]) => [number, item.package, item.kind, item.access]), [[0, 'shop', 'class', 'public'], [1, 'shop.box', 'class', 'public'], [3, 'shop', 'class', 'package']]);
  const lid = found.targets.find(item => item.name === 'Lid.java'); assert.deepEqual([lid.kind, lid.access, lid.package, fileURLToPath(lid.address)], ['interface', 'public', 'shop.box', at('app/src/main/java/shop/box/Lid.java')]);
  assert.equal(found.targets.find(item => item.name === 'Math').address, 'jrt:/java.base/java/lang/Math.class');
  // The text of an editor takes the place of the file, also when it has mistakes.
  const edited = await readDependencies([{ ...modules[0], files: [{ number: 5, path: at(names[1]), text: 'package shop.box;\n\npublic class Crate { Integer a = ; missing.Thing b; Long c; }\n' }] }], { home });
  assert.deepEqual(edited.uses.map(item => [item.file, edited.targets[item.target].name]), [[5, 'Integer'], [5, 'Long']]);
});

test('Analyze Dependencies asks for the scope of the file and shows what it uses', withJdk, async t => {
  let asked; const view = world(t, { changed: ['app/notes.txt'], answer: value => { asked = value; return { scope: value.place, tests: true, depth: 0 }; } }); await view.run('forward', 'app/src/main/java/shop/Shelf.java');
  assert.deepEqual(view.problems, []); const { place, ...rest } = asked; assert.deepEqual(rest, { kind: 'forward', project: 'shop', module: 'app', changes: true, scopes: [{ id: 'project', label: 'Project Files' }] }); assert.deepEqual([place.kind, place.label], ['file', '…\\app\\src\\main\\java\\shop\\Shelf.java']);
  const report = view.shown(); assert.equal(report.title, "Dependencies of File '…\\app\\src\\main\\java\\shop\\Shelf.java'"); assert.deepEqual(named(report).left, ['Shelf.java']);
  assert.deepEqual(named(report).links.filter(item => /java\.(?:java|lang)|Crate|Lid|Math/u.test(item)), ['Shelf.java > Crate.java', 'Shelf.java > Lid.java', 'Shelf.java > Math.java']);
  const math = report.nodes.find(node => node?.name === 'Math.java'), crate = report.nodes.find(node => node?.name === 'Crate.java'); assert.deepEqual(math, { name: 'Math.java', kind: 'final', access: 'public', package: 'java.lang', root: 'java.base', library: '< 20 >', type: 'java.lang.Math' });
  assert.deepEqual([crate.module, crate.content, crate.root, crate.package, crate.folder, crate.kind, crate.access, crate.test], ['app', 'app', 'src/main/java', 'shop.box', 'src/main/java/shop/box', 'class', 'public', undefined]);
  const number = report.nodes.indexOf(crate), found = await view.act({ do: 'usages', id: report.id, from: report.left, to: [number], heading: 'Uses' });
  assert.deepEqual(found.places.map(({ line, column, endColumn, type }) => [line, column, endColumn, type]), [[6, 17, 22, 'Usage in import'], [9, 28, 33, 'Usage in extends/implements clause'], [19, 16, 19, 'Unclassified']]); assert.deepEqual([found.heading, found.actions], ['Uses', []]);
  // A change after the analysis is seen: the file is read again.
  const file = view.at('app/src/main/java/shop/Shelf.java'); fs.writeFileSync(file, `\n${fs.readFileSync(file, 'utf8')}`); assert.deepEqual((await view.act({ do: 'usages', id: report.id, from: report.left, to: [number] })).places.map(item => item.line), [7, 10, 20]);
  await view.act({ do: 'open', id: report.id, node: number }); assert.deepEqual(view.opened, ['app/src/main/java/shop/box/Crate.java']); await view.act({ do: 'open', id: report.id, node: report.nodes.indexOf(math) }); assert.deepEqual(view.calls.at(-1), ['rocketbrain.java.debugWindow.openType', 'java.lang.Math']);
  assert.match((await view.act({ do: 'export', id: report.id })).text, /^<root isBackward="false">\n {2}<file path="\$PROJECT_DIR\$\/app\/src\/main\/java\/shop\/Shelf\.java">\n {4}<dependency path="[^"]+\/java\.base\/java\/[^"]+" \/>/u);
  await view.act({ do: 'close', id: report.id }); await assert.rejects(view.act({ do: 'rerun', id: report.id }), /Run it again/u);
});

test('the other directions, deeper levels, scopes and rules', withJdk, async t => {
  let choice; const view = world(t, { answer: value => choice(value), scopes: [{ id: 'named:n1', label: 'Boxes' }] }), only = report => named(report).links.filter(item => !/ > (?!Shelf|Crate|Lid)/u.test(item)), crate = 'app/src/main/java/shop/box/Crate.java';
  choice = value => ({ scope: value.place, tests: true, depth: 2 }); await view.run('forward', crate); let report = view.shown(); assert.deepEqual(named(report).left, ['Crate.java']); assert.deepEqual(only(report), ['Crate.java > Lid.java', 'Lid.java > Shelf.java', 'Shelf.java > Crate.java', 'Shelf.java > Lid.java']);
  const at = name => report.nodes.findIndex(node => node?.name === name); assert.equal(await view.act({ do: 'chain', id: report.id, from: report.left, to: at('Shelf.java') }), 'Crate.java -> Lid.java -> Shelf.java');
  choice = value => ({ scope: value.place, tests: true, within: { kind: 'project' } }); await view.run('backward', 'app/src/main/java/shop/Shelf.java'); report = view.shown(); assert.deepEqual([report.title, named(report)], ["Backward Dependencies of File '…\\app\\src\\main\\java\\shop\\Shelf.java'", { left: ['Shelf.java'], links: ['Lid.java > Shelf.java', 'ShelfTest.java > Shelf.java'] }]);
  // Without tests the sources of tests are left out; the other files of a module are listed.
  choice = () => ({ scope: { kind: 'module', name: 'app' }, tests: false }); await view.run('forward', crate); report = view.shown(); assert.deepEqual(named(report).left.sort(), ['Crate.java', 'Lid.java', 'Shelf.java', 'module-info.java', 'notes.txt']);
  choice = () => ({ scope: { kind: 'scope', id: 'named:n1', label: 'Boxes' }, tests: true }); await view.run('forward', crate); assert.deepEqual([view.shown().title, named(view.shown()).left.sort()], ["Dependencies of Scope 'Boxes'", ['Crate.java', 'Lid.java']]);
  choice = value => { assert.deepEqual(value, { kind: 'cyclic', project: 'shop', module: 'app', place: value.place }); return { scope: { kind: 'module', name: 'app' }, tests: false }; }; await view.run('cyclic', crate); report = view.shown();
  assert.deepEqual([report.title, report.packages.map(item => [item.name, item.cycles.map(circle => circle.map(step => [step.name, step.files.map(number => report.nodes[number].name)]))])], ["Cyclic Dependencies of Module 'app'", [['', []], ['shop', [[['shop', ['Shelf.java']], ['shop.box', ['Lid.java']]]]], ['shop.box', [[['shop.box', ['Lid.java']], ['shop', ['Shelf.java']]]]]]]);
  // A rule marks what is not allowed in every analysis that is open, and is kept in the project's settings.
  await view.act({ do: 'markIllegal', id: report.id, of: 'package:shop.box', in: 'package:shop' }); const update = view.calls.filter(([id]) => id === 'rocketbrain.desktop.dependencies.update').at(-1)[1]; assert.equal(update.id, report.id); assert.ok(update.illegal.length > 0);
  assert.deepEqual(view.settings.dependencyRules, { rules: [{ deny: true, of: 'package:shop.box', in: 'package:shop' }], skipImports: false }); const rules = await view.act({ do: 'rules' }); assert.deepEqual(rules.scopes.map(item => item.label), ['Project Files', 'All', 'Non-Project Files', 'Scratches and Consoles', 'Production', 'Tests', 'Open Files', 'All Changed Files', 'Boxes', "Package 'shop.box'", "Package 'shop'"]);
  await view.act({ do: 'saveRules', rules: [], skipImports: false }); assert.equal(view.settings.dependencyRules, undefined);
  choice = () => ({ scope: { kind: 'project' } }); await view.run('modules'); assert.deepEqual(view.calls.at(-1), ['rocketbrain.desktop.dependencies.modules', { project: 'shop', title: "Project 'shop'", modules: [{ name: 'shop', folder: view.root, uses: [], cycles: [], testCycles: [] }, { name: 'app', folder: view.at('app'), uses: [], cycles: [], testCycles: [] }] }]);
  choice = () => undefined; const before = view.calls.length; await view.run('forward'); assert.equal(view.calls.length, before, 'Cancel analyzes nothing');
  view.vscode.workspace.isTrusted = false; await view.run('forward'); assert.match(view.problems.at(-1), /Trust this project/u); view.part.dispose(); assert.equal(view.commands.size, 0);
});

test('the reader the app carries is the one of the source tree', () => {
  assert.equal(require('../src/java/dependency-reader-source.json'), fs.readFileSync(path.join(__dirname, '../runtime/java-dependencies/DependencyReader.java'), 'utf8'));
});
