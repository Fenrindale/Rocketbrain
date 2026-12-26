'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { mock, test } = require('node:test');
const { FAILED, createProcessorStart } = require('../src/java/processor-start');
const { collectProjects } = require('../src/java/workbench-model');
const { readBuildMark } = require('../src/java/runtime');
const { saved, temporary, write } = require('./helpers/lombok-fixture');

const LOMBOK = { version: '1.18.90', sha256: 'f'.repeat(64) }, SIGNED = { sources: [], buildFiles: [] }, tick = () => new Promise(resolve => setImmediate(resolve));

/** The part under test over the starts in one window. `settings`: the values of the user; `run.start(...)` is one start as index.js does it. */
function window(t, { settings = {}, remembered, bundled = { path: 'C:\\engine\\lombok.jar', ...LOMBOK } } = {}) {
  const memory = new Map(remembered ? [['rocketbrain.java.lombok.v1', remembered]] : []), lines = [], warnings = [], asked = [], data = temporary(t, 'rb-lombok-start-'); saved(data, 60000);
  const world = { settings, lines, warnings, asked, data, memory, busy: false, build: 1, answers: [], canRestart: true };
  const vscode = { window: { showWarningMessage: (...parts) => { warnings.push(parts); return Promise.resolve(world.answer); } } };
  const start = createProcessorStart({ vscode, output: { appendLine: line => lines.push(line), show: () => asked.push('log') }, memory: { get: key => memory.get(key), update: async (key, value) => { memory.set(key, value); } },
    config: () => ({ get: (key, fallback) => world.settings[key.replace('annotationProcessing.', '')] ?? fallback }), bundled: () => bundled, places: ['C:\\short'],
    engine: { isBusy: () => world.busy, async useGradleProcessors(isOn, hasGradle) { asked.push(['gradle', isOn, hasGradle]); },
      async buildAll(server) { asked.push('build'); await world.compiling; start.built(server, world.build); },
      async restart(begins) { if (!world.canRestart) return false; begins(); asked.push('restart'); start.ended(); return true; } } });
  t.after(() => start.dispose());
  /** made: what resolveLaunch says of the data; problem: why the jar could not be loaded. */
  world.begin = (found = {}, { made = {}, problem, gradle } = {}) => {
    const options = start.choose(found), isLoaded = Boolean(options.lombok) && !problem;
    start.begin({ data, annotationProcessing: { gradle: gradle ?? options.gradleAnnotationProcessing, lombok: isLoaded ? LOMBOK : null, ...problem && { lombokProblem: problem } },
      made: { agent: isLoaded ? LOMBOK.sha256 : 'none', gradle: options.gradleAnnotationProcessing, isStale: false, isProven: false, ...made } });
    return options;
  };
  world.run = async (...parts) => { const options = world.begin(...parts); start.ready(world.server = {}); await tick(); return options; };
  return Object.assign(world, { start });
}
const users = [{ name: 'web', tool: 'maven', usesLombok: true }, { name: 'core', tool: 'maven' }];

test('a project that used Lombok the last time starts with it, another one without', async t => {
  const known = window(t, { remembered: { lombok: true, seen: 1 } });
  const { lombok } = await known.run(SIGNED); assert.deepEqual(lombok, { override: undefined, bundled: { path: 'C:\\engine\\lombok.jar', ...LOMBOK }, places: ['C:\\short'] });
  assert.deepEqual(known.start.lombok(), lombok, 'the engines that only find declarations get it too');
  const other = window(t); assert.equal((await other.run(SIGNED)).lombok, undefined); assert.equal(other.start.lombok(), undefined);
  other.start.modulesRead([{ name: 'core', tool: 'maven' }]); assert.equal(other.memory.get('rocketbrain.java.lombok.v1').lombok, false); assert.deepEqual(other.asked, []);
});

test('when only the class paths show Lombok the engine starts again, once in a window', async t => {
  const world = window(t); await world.run(SIGNED);
  world.start.modulesRead([...users, ...['a', 'b', 'c'].map(name => ({ name, usesLombok: true }))]); await tick();
  assert.deepEqual(world.asked, ['restart']); assert.deepEqual(world.lines, ['Lombok is used by web, a, b and 1 more. The Java engine starts again with Lombok 1.18.90.']);
  assert.ok((await world.run(SIGNED, { made: { isStale: true } })).lombok, 'the class paths are kept in mind');
  world.start.modulesRead(users); await tick(); assert.deepEqual(world.asked, ['restart', 'build'], 'it is loaded now');
  // A project that lost Lombok and got it back would start the engine again and again.
  world.start.modulesRead([{ name: 'core' }]); world.start.ended(); await world.run(SIGNED); world.start.modulesRead(users); world.start.modulesRead(users); await tick();
  assert.deepEqual(world.asked, ['restart', 'build']); assert.deepEqual(world.lines.slice(1), ['Lombok is used by web. Restart the Java engine to load it.']);
});

test('without a jar, and with the setting off, nothing is loaded or promised', async t => {
  for (const world of [window(t, { bundled: null, remembered: { lombok: true, seen: 1 } }), window(t, { settings: { lombok: 'off', lombokJar: 'C:\\mine.jar' }, remembered: { lombok: true, seen: 1 } })]) {
    assert.equal((await world.run(SIGNED)).lombok, undefined); world.start.modulesRead(users); await tick();
    assert.deepEqual([world.asked, world.lines, world.warnings], [[], [], []]);
  }
  const named = window(t, { bundled: null, settings: { lombokJar: 'C:\\mine.jar' } }); await named.run(SIGNED); named.start.modulesRead(users); await tick();
  assert.deepEqual(named.lines, ['Lombok is used by web. The Java engine starts again with it.']);
});

test('the restart waits for what runs in the window', async t => {
  mock.timers.enable({ apis: ['setTimeout'] }); t.after(() => mock.timers.reset());
  const world = window(t); await world.run(SIGNED); world.busy = true; world.start.modulesRead(users); await tick(); assert.deepEqual(world.asked, []);
  mock.timers.tick(2000); await tick(); assert.deepEqual(world.asked, []);
  world.busy = false; world.canRestart = false; mock.timers.tick(2000); await tick(); assert.deepEqual([world.asked, world.lines], [[], []], 'the engine could not be restarted just then');
  world.canRestart = true; mock.timers.tick(2000); await tick(); assert.deepEqual(world.asked, ['restart']);
  mock.timers.tick(10000); await tick(); assert.deepEqual(world.asked, ['restart']);
  // Another start in the meantime, or the end of the window, is the end of it.
  const other = window(t); await other.run(SIGNED); other.busy = true; other.start.modulesRead(users); await tick(); await other.run(SIGNED); other.busy = false; mock.timers.tick(2000); await tick(); assert.deepEqual(other.asked, []);
});

test('an engine that does not come up with Lombok starts without it, and that is said once', async t => {
  const world = window(t, { remembered: { lombok: true, seen: 1 } }); assert.ok(world.begin(SIGNED).lombok);
  assert.equal(world.start.blame(true), true); assert.equal(world.begin(SIGNED).lombok, undefined); assert.equal(world.start.blame(true), false, 'the next one has no Lombok to blame');
  world.start.ended(); await tick(); assert.deepEqual(world.warnings, [], 'Java does not work without it either: nobody is told that it does');
  assert.equal((await world.run(SIGNED)).lombok, undefined); assert.deepEqual(world.warnings, [[FAILED, 'Open Log']]);
  world.start.modulesRead(users); await tick(); assert.deepEqual(world.asked, [], 'it is not tried again by itself'); assert.equal(world.warnings.length, 1);
  assert.equal(world.lines[0], 'The Java engine did not start with Lombok 1.18.90. It starts again without it.');
  world.start.settingsChanged(); assert.ok(world.begin(SIGNED).lombok, 'another choice in the settings gets a try'); assert.equal(world.start.blame(true), true); await world.run(SIGNED); assert.equal(world.warnings.length, 2);
});

test('Lombok is to blame for an engine that ends only until everything was compiled with it', async t => {
  const world = window(t, { remembered: { lombok: true, seen: 1 } }); let finish; world.compiling = new Promise(resolve => { finish = resolve; });
  await world.run(SIGNED, { made: { isStale: true } }); assert.deepEqual(world.asked, ['build']);
  finish(); await tick(); await tick(); assert.equal(world.start.blame(false), false); assert.deepEqual(readBuildMark(world.data), { agent: LOMBOK.sha256, gradle: true });
  saved(world.data, -60000); assert.equal(readBuildMark(world.data).agent, 'unsaved', 'what the engine forgets when it is killed now');
  const other = window(t, { remembered: { lombok: true, seen: 1 } }); other.compiling = new Promise(() => {}); await other.run(SIGNED, { made: { isStale: true } });
  assert.equal(other.start.blame(false), true); assert.equal(other.lines.at(-1), 'The Java engine ended with Lombok 1.18.90. It starts again without it.'); assert.deepEqual(readBuildMark(other.data), { agent: 'unknown', gradle: true }, 'the next start builds again');
  const proven = window(t, { remembered: { lombok: true, seen: 1 } }); proven.begin(SIGNED, { made: { isProven: true } }); assert.equal(proven.start.blame(false), false);
});

test('a jar that cannot be loaded is told with its setting, and the reason stands in the log', async t => {
  const world = window(t, { settings: { lombokJar: 'C:\\mine.jar' }, remembered: { lombok: true, seen: 1 } }); world.answer = 'Open Log';
  world.begin(SIGNED, { problem: 'The file is not a Lombok JAR.' }); assert.deepEqual(world.warnings, []); world.start.ready({}); await tick();
  assert.deepEqual(world.lines, ['The file is not a Lombok JAR.']); assert.deepEqual(world.warnings, [[FAILED + ' Check rocketbrain.java.annotationProcessing.lombokJar.', 'Open Log']]); assert.deepEqual(world.asked, ['log']);
  const own = window(t, { remembered: { lombok: true, seen: 1 } }); await own.run(SIGNED, { problem: 'The Lombok of the Java engine folder is damaged.' }); assert.equal(own.warnings[0][0], FAILED);
});

test('data that was made with other processors is compiled anew, once, before the next build', async t => {
  const world = window(t); let finish; world.compiling = new Promise(resolve => { finish = resolve; });
  await world.run({ ...SIGNED, gradleProject: true }, { gradle: false, made: { isStale: true } }); assert.deepEqual(world.asked, [['gradle', true, true], 'build']);
  let isSettled = false; const settled = world.start.settled().then(() => { isSettled = true; }); await tick(); assert.equal(isSettled, false); assert.equal(world.start.isStale(), true);
  let stop; await Promise.race([world.start.settled({ onCancellationRequested: act => { stop = act; return { dispose() {} }; } }), tick().then(() => stop())]);
  finish(); await settled; assert.equal(world.start.isStale(), false); assert.deepEqual(readBuildMark(world.data), { agent: 'none', gradle: true });
});

test('what did not go through is not written down, and not built again and again', async t => {
  for (const [answer, isStale] of [[0, false], ['FAILED', false], [3, true]]) {
    const world = window(t); world.build = answer; await world.run({ ...SIGNED, gradleProject: true }, { gradle: false, made: { isStale: true } }); await tick();
    assert.equal(world.start.isStale(), isStale, String(answer)); assert.deepEqual(readBuildMark(world.data), { agent: 'unknown', gradle: false });
  }
  // The first try may fail for a processor that is switched off for the second one. What is on the disk is old all the same until it goes through.
  const twice = window(t); twice.build = 0; await twice.run({ ...SIGNED, gradleProject: true }, { gradle: false, made: { isStale: true } }); await tick(); twice.start.built(twice.server, 1);
  saved(twice.data, -60000); assert.equal(readBuildMark(twice.data).agent, 'unsaved');
  const world = window(t); await world.run(SIGNED); assert.deepEqual(world.asked, [], 'an import has compiled everything'); assert.deepEqual(readBuildMark(world.data), { agent: 'none', gradle: true });
  world.start.built(world.server, 1); saved(world.data, -60000); assert.deepEqual(readBuildMark(world.data), { agent: 'none', gradle: true }, 'a project like most of them is not compiled anew after each engine that was killed');
});

test('the switch of the Gradle processors works while the engine runs, and Maven needs no build for it', async t => {
  const world = window(t); await world.run({ ...SIGNED, gradleProject: true }); world.settings.gradleEnabled = false; await world.start.gradleChanged();
  assert.deepEqual(world.asked, [['gradle', false, true], 'build']); assert.deepEqual(readBuildMark(world.data), { agent: 'none', gradle: false });
  await world.start.gradleChanged(); assert.equal(world.asked.length, 2, 'it is so already');
  const maven = window(t); await maven.run(SIGNED); maven.settings.gradleEnabled = false; await maven.start.gradleChanged(); assert.deepEqual(maven.asked, [['gradle', false, false]]);
  maven.start.modulesRead([{ name: 'web', tool: 'gradle' }]); maven.settings.gradleEnabled = true; await maven.start.gradleChanged(); assert.deepEqual(maven.asked.slice(1), [['gradle', true, true], 'build'], 'a Gradle module came with an import');
});

test('a module knows from its class path that it uses Lombok', async t => {
  const root = write(temporary(t, 'rb-lombok-model-'), { 'web/pom.xml': '<project/>', 'core/pom.xml': '<project/>' }), jar = 'C:\\m2\\org\\projectlombok\\lombok\\1.18.48\\lombok-1.18.48.jar';
  const request = async (command, [uri]) => command === 'java.project.getAll' ? ['web', 'core'].map(name => pathToFileURL(path.join(root, name)).href) : command === 'java.project.getClasspaths' ? { classpaths: [], modulepaths: [] }
    : command === 'java.project.getSettings' ? { 'org.eclipse.jdt.ls.core.classpathEntries': [{ path: String(uri).endsWith('web') ? jar : 'C:\\m2\\gson-2.11.0.jar' }] } : null;
  const { projects } = await collectProjects({ request, folders: [{ uri: { scheme: 'file', fsPath: root, toString: () => pathToFileURL(root).href } }] });
  assert.deepEqual(projects.map(({ name, usesLombok }) => [name, usesLombok]).sort(), [['core', undefined], ['web', true]]);
});
