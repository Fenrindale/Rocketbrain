'use strict';

// Run with Coverage in the extension host (src/java/coverage-report.js and coverage-vscode.js): what a run measures, which suites are
// kept and shown, and what the Project view says. The virtual machine is a stand-in, except in the last test, which needs the engine of
// an installed app: ROCKETBRAIN_ENGINE_EXTENSION=<…/resources/app/extensions/rocketbrain>.

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { readBundledEngine } = require('../src/java/bundled-engine');
const report = require('../src/java/coverage-report');
const { ASK, COMMANDS, MARK, UPDATE, registerCoverage } = require('../src/java/coverage-vscode');

// A folder with a plain name: the one of the user may have other letters.
const besideTests = () => { const folder = path.join(__dirname, '..', 'test-output'); fs.mkdirSync(folder, { recursive: true }); return fs.mkdtempSync(path.join(folder, 'coverage-')); };
const facts = rows => [...rows.map(row => row.join('\t')), 'end', ''].join('\n');
const crate = [['class', 'shop/Crate', 'Crate.java', '0'], ['method', '<init>', '()V', '1'], ['method', 'size', '()I', '1'], ['method', 'never', '()V', '0'],
  ['line', 3, 2, 0, 0], ['line', 5, 1, 1, 2], ['line', 6, 0, 0, 0],
  ['class', 'shop/Crate$Lid', 'Crate.java', '0'], ['method', 'open', '()V', '0'], ['line', 9, 0, 0, 2]];
const shelf = [['class', 'shop/wall/Shelf', 'Shelf.java', '0'], ['method', 'hold', '()V', '1'], ['line', 4, 2, 2, 2], ['class', 'shop/wall/Named', 'Named.java', '0']];

test('what JaCoCo found becomes classes of the project and lines of its files', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-cov-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const found = report.projectClasses(report.readClasses(facts([...crate, ...shelf])), name => path.join(root, name));
  // A class inside another one belongs to it, and one without lines is not measured.
  assert.deepEqual(found.classes, [{ name: 'shop.Crate', counts: [1, 2, 2, 4, 2, 4, 1, 4], uri: pathToFileURL(path.join(root, 'shop/Crate.java')).href },
    { name: 'shop.wall.Shelf', counts: [1, 1, 1, 1, 1, 1, 2, 2], uri: pathToFileURL(path.join(root, 'shop/wall/Shelf.java')).href }]);
  assert.deepEqual(Object.values(found.files), [[[3, 2, 0, 0], [5, 1, 1, 2], [6, 0, 0, 0], [9, 0, 0, 2]], [[4, 2, 2, 2]]]);
  assert.deepEqual([...report.projectNotes(found.classes, [root])].map(([file, text]) => [path.relative(root, file).replaceAll('\\', '/'), text]), [
    ['shop', '66% classes, 60% lines covered'], ['', '66% classes, 60% lines covered'], ['shop/wall', '100% classes, 100% lines covered'],
    ['shop/Crate.java', '50% methods, 50% lines covered'], ['shop/wall/Shelf.java', '100% methods, 100% lines covered']]);
  // Without a source file there is only the name.
  assert.deepEqual(report.projectClasses(report.readClasses(facts(shelf))), { classes: [{ name: 'shop.wall.Shelf', counts: [1, 1, 1, 1, 1, 1, 2, 2] }], files: {} });
  for (const text of ['', 'class\ta/B\tB.java\t0\n', facts([['class', 'a/B', 'B.java', '0'], ['line', 'x', 1, 0, 0]])]) assert.throws(() => report.readClasses(text), { code: 'ROCKETBRAIN_COVERAGE' });
});

test('a pattern names classes the way JaCoCo does', () => {
  assert.deepEqual(report.patterns([{ name: 'shop.*' }, { name: ' shop.Crate ' }, { name: 'a.B', enabled: false }, { name: 'a:b' }, { name: 'x,y=z' }, {}, { name: 'shop.*' }]), ['shop.*', 'shop.Crate', 'shop.Crate$*']);
  assert.deepEqual([report.packagePattern('shop.wall.Shelf'), report.packagePattern('Shelf'), report.packagePattern()], [[{ name: 'shop.wall.*', enabled: true }], [], []]);
  assert.deepEqual([report.percent(0, 0), report.percent(2, 3), report.percent(999, 1000)], [100, 66, 99]);
});

// The parts of VS Code and of the Java engine the coverage uses, and a project of two source folders.
function world(t, { settings = {}, answer, stored, name = 'storage' } = {}) {
  const away = besideTests(); t.after(() => fs.rmSync(away, { recursive: true, force: true }));
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-cov-'))), project = path.join(base, 'project'), sources = path.join(project, 'src'), classes = path.join(project, 'out', 'classes'), tests = path.join(project, 'out', 'test-classes');
  for (const folder of [path.join(sources, 'shop', 'wall'), classes, tests]) fs.mkdirSync(folder, { recursive: true });
  for (const name of ['shop/Crate.java', 'shop/wall/Shelf.java', 'shop/notes.txt', 'Plain.java', 'shop/package-info.java']) fs.writeFileSync(path.join(sources, name), '');
  const commands = new Map(), state = new Map(stored ? [['rocketbrain.java.coverageSuites.v1', stored(base)]] : []), listeners = {}, requests = [], sent = [], said = [], asked = [];
  const listen = name => listener => { listeners[name] = listener; return { dispose: () => { delete listeners[name]; } }; };
  const uri = file => ({ scheme: 'file', fsPath: file, toString: () => pathToFileURL(file).href });
  const vscode = { Uri: { file: uri, parse: text => ({ toString: () => text }) },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: uri(project) }], getConfiguration: () => ({ get: (key, usual) => settings[key] ?? usual }), onDidChangeConfiguration: listen('settings') },
    window: { showErrorMessage: message => { said.push(message); }, registerTreeDataProvider: () => ({ dispose() {} }) }, debug: { onDidStartDebugSession: listen('start'), onDidTerminateDebugSession: listen('end') },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; },
      executeCommand: async (id, value) => { if (id === ASK) { asked.push(value); return answer; } if (id === 'rocketbrain.editor.openInApplication') { sent.push(['browser', value.fsPath]); return; } assert.equal(id, UPDATE); sent.push(value); } } };
  const context = { storageUri: uri(path.join(base, name)), workspaceState: { get: key => state.get(key), update: async (key, value) => { state.set(key, structuredClone(value)); } } };
  const run = (file, args, options, done) => {
    assert.deepEqual([path.basename(file).replace('.exe', ''), args[3], path.basename(args[4])], ['java', '-cp' === args[2] ? args[3] : '', 'CoverageReader.java']); assert.ok(fs.existsSync(args[4]));
    const request = fs.readFileSync(args[5], 'utf8').trim().split('\n').map(line => line.split(/=(.*)/su).slice(0, 2)); requests.push(request);
    if (world.broken) done(Error('gone'), '', 'java.io.EOFException\n\tat x'); else done(null, facts([...crate, ...shelf]), '');
  };
  const coverage = registerCoverage(vscode, { context, run, away: () => away, clock: () => 1000, tools: () => ({ javaHome: path.join(base, 'jdk'), agent: path.join(base, 'agent.jar'), library: path.join(base, 'cli.jar') }),
    java: { workbench: { getSnapshot: () => ({ projects: [{ uri: 'file:///project', sourceRoots: [{ path: sources }, { path: path.join(base, 'gone'), unavailable: true }] }] }) }, requestWorkspaceCommand: async (command, args) => { assert.deepEqual([command, args], ['java.project.getClasspaths', ['file:///project', { scope: 'test' }]]); return { classpaths: [classes, tests, path.join(base, 'lib.jar')] }; } } });
  t.after(() => { coverage.dispose(); fs.rmSync(base, { recursive: true, force: true }); });
  const suites = () => state.get('rocketbrain.java.coverageSuites.v1') ?? [];
  // A program of the debugger that ends and leaves its data behind.
  async function program(request, left = true) {
    const started = coverage.begin(request), session = { id: `session-${requests.length}-${request.name}`, configuration: { ...started.settings, classPaths: [classes, tests, path.join(base, 'lib.jar')], modulePaths: [] } }, count = sent.length + said.length;
    listeners.start(session); if (left) fs.writeFileSync(started.argument.match(/destfile=([^,]+)/u)[1], Buffer.from([1, 0xc0, 0xc0, 0x10])); listeners.end(session);
    for (let turns = 0; turns < 800 && sent.length + said.length === count; turns++) await new Promise(resolve => setTimeout(resolve, 10));
    return started;
  }
  return { base, away, project, sources, classes, tests, coverage, program, requests, sent, said, asked, suites, listeners, commands, settings, act: (action, more) => commands.get(COMMANDS.act)({ action, ...more }) };
}

test('a program runs with the agent of JaCoCo and its data is shown when it ends', async t => {
  const own = world(t), started = await own.program({ name: 'Till', include: [{ name: 'shop.*', enabled: true }], exclude: [{ name: 'shop.Old' }] });
  assert.match(started.argument, /^-javaagent:.+agent\.jar=destfile=.+\.exec,append=false,includes=shop\.\*,excludes=shop\.Old:shop\.Old\$\*$/u); assert.ok(started.settings[MARK].id);
  // Test classes are left out, as the setting says.
  assert.deepEqual(own.requests[0].slice(1), [['classes', own.classes], ['sources', own.sources], ['include', 'shop.*'], ['exclude', 'shop.Old'], ['exclude', 'shop.Old$*'], ['title', 'Till']]);
  const [state] = own.sent; assert.deepEqual([own.sent.length, state.title, state.activate, state.suites, state.active.length], [1, 'Till', true, [{ id: state.active[0], name: 'Till Coverage Results', time: 1000, runner: 'JaCoCo' }], 1]);
  assert.deepEqual(state.classes.map(item => item.name), ['shop.Crate', 'shop.wall.Shelf']); assert.equal(Object.keys(state.files).length, 2);
  assert.equal(own.coverage.note(path.join(own.sources, 'shop', 'Crate.java')), '50% methods, 50% lines covered'); assert.equal(own.coverage.note(own.project), undefined);
  own.settings.showInProject = false; assert.equal(own.coverage.note(own.sources), undefined);
  // The same configuration again takes the place of its earlier data.
  const [old] = own.suites(); await own.program({ name: 'Till' }); assert.equal(own.suites().length, 1); assert.notEqual(own.suites()[0].id, old.id); assert.equal(fs.existsSync(old.file), false); assert.deepEqual(own.asked, []);
  // Hidden again, nothing is said any more.
  own.settings.showInProject = true; await own.act('hide'); const { suites, ...hidden } = own.sent.at(-1); assert.deepEqual([suites.length, hidden], [1, { active: [] }]); assert.equal(own.coverage.note(own.sources), undefined);
});

test('the agent writes to a folder whose name it can read', async t => {
  const own = world(t, { name: '저장, 소' }), started = await own.program({ name: 'Till' });
  assert.equal(path.dirname(started.argument.match(/destfile=([^,]+)/u)[1]), own.away); assert.deepEqual(fs.readdirSync(own.away), []);
  assert.equal(path.dirname(own.suites()[0].file), path.join(own.base, '저장, 소', 'coverage')); assert.equal(own.sent.at(-1).title, 'Till');
});

test('other data on the screen is replaced, joined or left as the answer says', async t => {
  for (const [answer, shown] of [['replace', ['Two']], ['add', ['One', 'Two']], ['ignore', ['One']], [undefined, ['One']]]) {
    const own = world(t, { answer }); await own.program({ name: 'One' }); await own.program({ name: 'Two', include: [{ name: 'shop.*' }] });
    const last = own.sent.at(-1); assert.deepEqual([own.asked, last.active.map(id => last.suites.find(item => item.id === id).name)], [['Two Coverage Results'], shown.map(name => `${name} Coverage Results`)], String(answer));
    // The window is named after the one that was there first.
    assert.equal(last.title, shown[0]);
    // One without a filter lifts the filter of the other.
    if (answer === 'add') assert.deepEqual(own.requests.at(-1).filter(([name]) => name === 'include' || name === 'run').length, 2);
  }
  const own = world(t, { settings: { whenGathered: 'add', activateView: false, collectTests: true } }); await own.program({ name: 'One' }); await own.program({ name: 'Two' });
  assert.deepEqual([own.asked, own.sent.at(-1).active.length, own.sent.at(-1).activate], [[], 2, false]); assert.deepEqual(own.requests[0].filter(([name]) => name === 'classes').map(([, value]) => value), [own.classes, own.tests]);
});

test('what differs from the main branch is marked, but not in a folder the repository leaves out', async t => {
  for (const ignored of [false, true]) {
    const own = world(t), git = (...args) => execFileSync('git', ['-c', 'user.name=Solo', '-c', 'user.email=solo@example.invalid', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], { cwd: own.base, stdio: 'ignore' });
    fs.writeFileSync(path.join(own.base, '.gitignore'), ignored ? 'project/\n' : 'out/\n');
    git('init', '-b', 'main'); git('add', '.'); git('commit', '-m', 'first'); git('update-ref', 'refs/remotes/origin/main', 'HEAD'); fs.writeFileSync(path.join(own.sources, 'shop', 'Crate.java'), 'class Crate {}');
    await own.program({ name: 'Till' }); const state = own.sent.at(-1);
    assert.deepEqual([state.base, state.classes.map(item => item.modified)], ignored ? [undefined, [undefined, undefined]] : ['origin/main', [true, false]]);
  }
});

test('a program that left no data, and data that cannot be read, are said', async t => {
  const own = world(t); await own.program({ name: 'Till' }, false); assert.deepEqual(own.said, ['Till ended before its coverage could be saved.']); assert.deepEqual(own.suites(), []);
  world.broken = true; t.after(() => { world.broken = false; });
  await own.program({ name: 'Till' }); for (let turns = 0; turns < 100 && own.said.length < 2; turns++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual([own.said[1], own.sent.at(-1).active], ['The coverage data could not be read. java.io.EOFException', []]);
});

test('tests of several projects become one suite', async t => {
  const own = world(t), files = ['a', 'b'].map(name => { const file = path.join(own.base, `${name}.exec`); fs.writeFileSync(file, name); return file; });
  await own.coverage.tests({ name: 'All tests', projects: [{ file: files[0], folders: [own.classes] }, { file: files[1], folders: [own.classes, own.tests], sources: [own.project] }, { file: path.join(own.base, 'none') }], include: [{ name: 'shop.*' }] });
  const [suite] = own.suites(); assert.equal(fs.readFileSync(suite.file, 'utf8'), 'ab'); assert.deepEqual([suite.folders, suite.sources, suite.include], [[own.classes], [own.sources, own.project], ['shop.*']]);
  await assert.rejects(own.coverage.tests({ name: 'None', projects: [{ file: path.join(own.base, 'none'), folders: [] }] }), /None ended before/u);
});

test('suites are chosen, removed, taken from a file and written as pages', async t => {
  const own = world(t, { stored: base => [{ id: 'old', name: 'Old', file: path.join(base, 'old.exec'), time: 5 }, { id: 4 }] });
  fs.writeFileSync(path.join(own.base, 'old.exec'), 'x'); assert.deepEqual(await own.act('state'), { suites: [{ id: 'old', name: 'Old', time: 5, runner: 'JaCoCo' }], active: [] });
  const file = path.join(own.base, 'nightly.exec'); fs.writeFileSync(file, 'PK'); await assert.rejects(own.act('import', { files: [file] }), /nightly\.exec holds no JaCoCo data/u);
  fs.writeFileSync(file, Buffer.from([1, 0xc0, 0xc0, 0x10, 7])); const [id] = await own.act('import', { files: [file] }); assert.deepEqual(own.suites()[0].folders, [own.classes]);
  await own.act('show', { ids: [id, 'nobody'] }); assert.deepEqual([own.sent.at(-1).active, own.sent.at(-1).title, own.sent.at(-1).activate], [[id], 'nightly', true]);
  const pages = path.join(own.base, 'pages'); assert.equal(await own.act('folder'), path.join(own.project, 'htmlReport')); await assert.rejects(own.act('generate', { folder: 'pages' }), /Choose a folder/u);
  assert.equal(await own.act('generate', { folder: pages, open: true }), path.join(pages, 'index.html')); assert.deepEqual(own.requests.at(-1).at(-1), ['html', pages]); assert.deepEqual(own.sent.at(-1), ['browser', path.join(pages, 'index.html')]);
  // Removed, the file of the user stays; deleted, it goes.
  await own.act('remove', { ids: [id] }); assert.equal(fs.existsSync(file), true); assert.deepEqual(own.sent.at(-1).active, []); await assert.rejects(own.act('generate', { folder: pages }), /No coverage is shown/u);
  await own.act('remove', { ids: ['old'], files: true }); assert.equal(fs.existsSync(path.join(own.base, 'old.exec')), false); assert.deepEqual(own.suites(), []);
  await assert.rejects(own.act('constructor'), /Unknown coverage action/u);
  assert.deepEqual(await own.coverage.names(), { classes: ['Plain', 'shop.Crate', 'shop.wall.Shelf'], packages: ['shop', 'shop.wall'] });
});

const installed = process.env.ROCKETBRAIN_ENGINE_EXTENSION, engine = installed && readBundledEngine(path.resolve(installed));
test('JaCoCo of the installed app measures a program', { skip: !engine }, t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-cov-live-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'src', 'shop', 'Till.java'), out = path.join(root, 'out'), bin = name => path.join(engine.javaHome, 'bin', name); fs.mkdirSync(path.dirname(source), { recursive: true });
  fs.writeFileSync(source, ['package shop;', 'public class Till {', '  public static void main(String[] all) {', '    int sum = all.length > 0 ? 1 : 2;', '    if (sum == 2) {', '      System.out.println(sum);', '    } else {', '      unused();', '    }', '  }', '  static void unused() {', '  }', '}', ''].join('\n'));
  execFileSync(bin('javac'), ['-g', '-d', out, source]); const away = besideTests(), data = path.join(away, 'run.exec'); t.after(() => fs.rmSync(away, { recursive: true, force: true }));
  execFileSync(bin('java'), [`-javaagent:${engine.testing.jacocoAgentJar}=destfile=${data},includes=shop.*`, '-cp', out, 'shop.Till']);
  const request = path.join(root, 'request.txt'), read = more => { fs.writeFileSync(request, [`run=${data}`, `classes=${out}`, `sources=${path.join(root, 'src')}`, ...more, ''].join('\n')); return execFileSync(bin('java'), ['-cp', engine.testing.jacocoCliJar, path.join(__dirname, '..', 'runtime', 'java-coverage', 'CoverageReader.java'), request], { encoding: 'utf8' }); };
  const found = report.projectClasses(report.readClasses(read([])), name => path.join(root, 'src', name));
  assert.deepEqual(found.classes.map(item => [item.name, item.counts]), [['shop.Till', [1, 1, 1, 3, 4, 7, 2, 4]]]);
  assert.deepEqual(Object.values(found.files)[0].map(([line, state]) => [line, state]), [[2, 0], [4, 1], [5, 1], [6, 2], [8, 0], [10, 2], [12, 0]]);
  assert.deepEqual(report.readClasses(read(['exclude=shop.*'])), []); const pages = path.join(root, 'pages'); read([`html=${pages}`, 'title=Till']); assert.match(fs.readFileSync(path.join(pages, 'index.html'), 'utf8'), /Till/u);
});
