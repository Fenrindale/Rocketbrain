'use strict';

// Annotation processors that cannot run in the Java engine or never end there (src/java/processor-failure.js). The engine here is a stand-in
// that answers as the real one was seen to answer (docs/desktop-04970-processors.md).

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { createEngineBuilds, endProcess } = require('../src/java/processor-failure');

const PROCESSING = 'org.eclipse.jdt.core.compiler.processAnnotations', ENTRIES = 'org.eclipse.jdt.ls.core.classpathEntries', NATURES = 'org.eclipse.jdt.ls.core.natureIds', OUTPUT = 'org.eclipse.jdt.ls.core.outputPath';
const LOGGED = '2026. 12. 25. Problems occurred when invoking code from plug-in: "org.eclipse.core.resources".\njava.lang.IllegalArgumentException\n\tat ', BROKEN_OFF = LOGGED + 'org.eclipse.jdt.internal.core.builder.JavaBuilder.build(JavaBuilder.java:221)';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(isSo, text) { for (let left = 400; left--; await wait(5)) if (isSo()) return; assert.fail(text ?? 'it did not come to that'); }
function stopper() { const heard = new Set(); return { token: { isCancellationRequested: false, onCancellationRequested(run) { heard.add(run); return { dispose: () => heard.delete(run) }; } }, stop() { this.token.isCancellationRequested = true; for (const run of [...heard]) run(); } }; }

/** A project whose modules have a processor each: 'good' runs, 'javac' throws in the engine, 'broken' is a module that fails without one, 'endless' never ends,
 * 'twice' writes a class that another source folder of the module has too. gradleWanted: the setting for processors of Gradle projects. */
function shop(t, kinds, { gradle = false, memory = new Map(), patience, entries, gradleWanted } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-processors-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const uriOf = name => pathToFileURL(path.join(root, name) + path.sep).href, buildFile = name => path.join(root, name, gradle ? 'build.gradle' : 'pom.xml');
  for (const name of Object.keys(kinds)) { fs.mkdirSync(path.join(root, name)); fs.writeFileSync(buildFile(name), gradle ? '' : `<project><parent><artifactId>shop</artifactId></parent><artifactId>${name}</artifactId></project>`); }
  const shown = [], lines = [], restarts = [], built = [], said = []; let answer, errors = [], client, runs = false;
  const document = { isClosed: false, languageId: 'java', uri: { scheme: 'file', toString: () => `${uriOf(Object.keys(kinds)[0])}Main.java` } };
  const vscode = { DiagnosticSeverity: { Error: 0 }, languages: { getDiagnostics: () => errors }, window: { visibleTextEditors: [], showWarningMessage: (text, ...buttons) => { shown.push([text, ...buttons]); return Promise.resolve(answer?.(text, buttons)); } }, workspace: { textDocuments: [], workspaceFolders: [{ uri: { scheme: 'file', fsPath: root } }] } };
  const kept = { get: key => memory.get(key), update: async (key, value) => { memory.set(key, structuredClone(value)); } };
  /** Another start of the engine. Maven's import switches the processors on again, Gradle's leaves them as they were. */
  const state = new Map(Object.keys(kinds).map(name => [name, { on: kinds[name] !== undefined, classes: false }]));
  function engine() {
    const asked = [], waiting = []; let isStuck = false, ownBuilding = true, isLate = false;
    const compile = (names, isWhole, isAlone = false) => {
      const failed = [];
      for (const name of names) { const one = state.get(name); if (!isWhole && one.isKnown) continue; one.isKnown = true; const output = path.join(root, name, 'target', 'classes', name); fs.rmSync(output, { recursive: true, force: true });
        one.classes = !(one.on && ['javac', 'endless'].includes(kinds[name])) && kinds[name] !== 'broken'; if (one.classes) { fs.mkdirSync(output, { recursive: true }); fs.writeFileSync(path.join(output, 'Main.class'), ''); } if (one.on && kinds[name] === 'endless') { isStuck = true; return undefined; } if (!one.classes) failed.push(name); }
      if (failed.length && !isAlone) builds.noted(`2026. 12. 25. Failed to build workspace.\norg.eclipse.core.internal.resources.ResourceException: Errors occurred during the build.\n${failed.map(name => `Contains: Errors running builder 'Java Builder' on project '${own.nameOf(name)}'.`).join('\n')}`);
      const twice = names.filter(name => kinds[name] === 'twice'), madeBy = name => path.join(root, name, 'bin', 'generated-sources', 'annotations');
      for (const name of twice) { fs.rmSync(madeBy(name), { recursive: true, force: true }); if (state.get(name).on) { fs.mkdirSync(path.join(madeBy(name), 'sea'), { recursive: true }); fs.writeFileSync(path.join(madeBy(name), 'sea', 'QShip.java'), ''); } }
      return failed.length ? 0 : twice.some(name => state.get(name).on) ? 2 : 1;
    };
    const own = { asked, nameOf: name => name, builds: () => asked.filter(item => /^(?:full|changes|debug)/u.test(item)).splice(0), isOwnBuilding: () => ownBuilding,
      setOwnBuilding(isOn) { ownBuilding = isOn; asked.push(isOn ? 'own on' : 'own off'); if (isOn) own.buildAlone(); },
      /** What the engine compiles by itself: its log says less then. */
      buildAlone() { if (ownBuilding && !isStuck && compile([...state.keys()], false, true) === 0) builds.noted('2026. 12. 25. Errors occurred during the build.'); },
      /** It begins with that when somebody else asks for a build. Then it only logs what broke the module off, and the other build finds nothing to do. */
      buildLate() { isLate = true; },
      end() { for (const { reject } of waiting.splice(0)) reject(Object.assign(Error('ended'), { code: -32097 })); },
      sendRequest(method, params, token) {
        const reply = async () => {
          const { command, arguments: args = [] } = params ?? {}, name = [...state.keys()].find(item => uriOf(item) === args[0]);
          if (command === 'java.project.getAll') return [...state.keys()].map(uriOf);
          if (command === 'java.project.getSettings') return { [PROCESSING]: state.get(name).on ? 'enabled' : 'disabled', [NATURES]: [gradle ? 'org.eclipse.buildship.core.gradleprojectnature' : 'org.eclipse.m2e.core.maven2Nature'], [OUTPUT]: path.join(root, name, 'target', 'classes'), ...entries && { [ENTRIES]: entries(path.join(root, name), name) } };
          if (command === 'java.project.refreshDiagnostics') { asked.push('look again'); return null; }
          if (isStuck) return new Promise((_resolve, reject) => { waiting.push({ reject }); token?.onCancellationRequested(() => reject(Object.assign(Error('cancelled'), { code: -32800 }))); });
          if (command === 'java.project.updateSettings') { state.get(name).on = args[1][PROCESSING] === 'enabled'; asked.push(`${name} ${args[1][PROCESSING]}`); return null; }
          const isWhole = params === true || params?.isFullBuild === true, names = params?.identifiers ? [...state.keys()].filter(item => params.identifiers.some(({ uri }) => uri === uriOf(item))) : [...state.keys()];
          asked.push(command ? 'debug' : `${isWhole ? 'full' : 'changes'} ${params?.identifiers ? names.join('+') : 'all'}`);
          if (isLate) { isLate = false; if (compile([...state.keys()], false, true) === 0) builds.noted(BROKEN_OFF); }
          const result = compile(names, isWhole); return result === undefined ? reply() : result;
        };
        return reply();
      } };
    return own;
  }
  let builds;
  function start({ isReloaded = !gradle, isLate = false } = {}) {
    if (isReloaded) for (const [name, one] of state) { one.on = kinds[name] !== undefined; one.isKnown &&= false; }
    const settings = { java: { autobuild: { enabled: true } } }; builds.starting(settings); client = engine(); if (!settings.java.autobuild.enabled) client.setOwnBuilding(false); else if (isLate) client.buildLate(); else client.buildAlone();
    return client;
  }
  function open() { // The window, whose memory for this project outlives it.
    builds = createEngineBuilds(vscode, { server: () => client, memory: kept, output: { appendLine: line => lines.push(line), error: line => lines.push(line), show: () => shown.push('the log') }, restart: async () => { restarts.push(client); client.end(); start(); },
      programsRun: () => runs, gradleWanted, ownBuilding: async isOn => client.setOwnBuilding(isOn), built: (result, uris) => built.push([result, uris?.length]), patience: patience ?? 60, lasting: 20 });
    builds.onDidSay(text => said.push(text));
  }
  open();
  return { root, state, shown, isMarked: () => memory.get('rocketbrain.java.unfinishedBuild.v1') === true, lines, restarts, built, said, memory, buildFile, uriOf, start, open, get builds() { return builds; }, get client() { return client; }, kept: () => Object.keys(memory.get('rocketbrain.java.processorsOff.v1') ?? {}).map(item => path.basename(item)).sort(),
    set answer(run) { answer = run; }, wrong() { vscode.workspace.textDocuments = [document]; errors = [{ source: 'Java', severity: 0 }]; }, set runs(is) { runs = is; }, run: how => builds.run(client, how), log: () => client.asked.splice(0) };
}
const OFF = name => `The annotation processors of ${name} cannot run in the Java engine and were switched off. Build it with Maven or Gradle to run them.`;

const STUCK = names => `A build in the Java engine did not end, so the annotation processors of ${names} were switched off in it. Build ${names.includes(',') ? 'these modules' : 'it'} with Maven or Gradle to run them.`;

test('a module whose processor cannot run in the engine is compiled without it, and that is said once', async t => {
  const view = shop(t, { core: undefined, dock: 'good', sea: 'javac' }); view.start(); view.log(); view.answer = () => 'Open Log';
  assert.equal(await view.run({ full: true }), 1); assert.deepEqual(view.log(), ['full all', 'sea disabled', 'full all']);
  assert.deepEqual([...view.state].map(([name, one]) => [name, one.on, one.classes]), [['core', false, true], ['dock', true, true], ['sea', false, true]]);
  assert.deepEqual([view.shown, view.kept(), view.said], [[[OFF('sea'), 'Open Log'], 'the log'], ['sea'], ['Compiling sea again without annotation processors', OFF('sea')]]); assert.ok(view.lines.includes(OFF('sea')));
  // buildStart hears of each build of everything (engine-client.js).
  assert.deepEqual(view.built, [[0, undefined], [1, undefined]]);
  assert.equal(await view.run({ full: true }), 1); assert.deepEqual([view.log(), view.shown.length, view.builds.failureText()], [['full all'], 2, undefined]);
});

test('the engine fails by itself first, and then a build of changes says that all is well', async t => {
  const view = shop(t, { core: undefined, sea: 'javac' }), told = []; view.start(); assert.equal(view.state.get('sea').classes, false); view.log();
  assert.equal(await view.run({ onEverything: () => told.push(1) }), 1); assert.deepEqual([view.log(), told, view.state.get('sea').classes], [['full all', 'sea disabled', 'full all'], [1], true]);
  assert.equal(await view.run(), 1); assert.deepEqual(view.log(), ['changes all']);
  // The same before a run, whose command compiles changes only, and for one module.
  for (const how of [{ debug: { command: 'vscode.java.buildWorkspace', arguments: ['{}'] } }, { uris: ['sea'] }]) {
    const other = shop(t, { core: undefined, sea: 'javac' }); other.start(); other.log(); assert.equal(await other.run({ ...how, uris: how.uris?.map(other.uriOf) }), 1);
    assert.deepEqual(other.log(), ['full all', 'sea disabled', 'full all', ...how.debug ? ['debug'] : []]);
  }
});

// Measured: Build pressed while the engine begins to compile the project by itself. It answered 1, sea had no class, and nobody was told.
test('a build of changes that comes while the engine compiles by itself does not hide the module that broke off there', async t => {
  for (const [how, first, last] of [[{}, 'changes all', []], [{ uris: ['core'] }, 'changes core', []], [{ debug: { command: 'vscode.java.buildWorkspace', arguments: ['{}'] } }, 'debug', ['debug']]]) {
    const view = shop(t, { core: undefined, sea: 'javac' }), told = []; view.start({ isLate: true }); view.log();
    assert.equal(await view.run({ ...how, uris: how.uris?.map(view.uriOf), onEverything: () => told.push(1) }), 1);
    assert.deepEqual([view.log(), told.length, view.state.get('sea').classes, view.shown.map(item => item[0])], [[first, 'full all', 'sea disabled', 'full all', ...last], 1, true, [OFF('sea')]]);
    assert.equal(await view.run(), 1); assert.deepEqual(view.log(), ['changes all'], 'it is over then');
  }
  // Another part of the engine can fail as well: that leaves no module without classes.
  const other = shop(t, { core: 'good' }); other.start(); other.log(); other.builds.noted(LOGGED + 'org.eclipse.core.internal.events.NotificationManager$1.run(NotificationManager.java:307)');
  await other.run(); assert.deepEqual(other.log(), ['changes all']);
});

test('one module is built again alone, and its name can be another one than that of its folder', async t => {
  const view = shop(t, { core: undefined, sea: 'javac' }); view.start(); await view.run({ full: true }); view.state.get('sea').on = true; view.log();
  assert.equal(await view.run({ full: true, uris: [view.uriOf('sea')] }), 1); assert.deepEqual(view.log(), ['full sea', 'sea disabled', 'full sea']); assert.deepEqual(view.built.at(-1), [1, 1]);
  const named = shop(t, { core: 'good', sea: 'javac' }); fs.writeFileSync(named.buildFile('sea'), '<project><!-- <artifactId>x</artifactId> --><parent><artifactId>shop</artifactId></parent><dependencies><dependency><artifactId>core</artifactId></dependency></dependencies><artifactId>open-sea</artifactId></project>');
  named.start().nameOf = name => name === 'sea' ? 'open-sea' : name; named.log(); assert.equal(await named.run({ full: true }), 1); assert.deepEqual(named.log(), ['full all', 'sea disabled', 'full all']); assert.equal(named.shown[0][0], OFF('open-sea'));
  // A name that the engine made up: it is the module that has processors and no class.
  const made = shop(t, { core: 'good', sea: 'javac' }); fs.mkdirSync(path.join(made.root, 'core', 'target', 'classes', 'shop'), { recursive: true }); fs.writeFileSync(path.join(made.root, 'core', 'target', 'classes', 'shop', 'Core.class'), '');
  made.start().nameOf = name => `${name}-1`; made.log(); assert.equal(await made.run({ full: true }), 1); assert.deepEqual(made.log(), ['full all', 'sea disabled', 'full all']);
});

test('a build of one module does not hide another one that broke off while the engine compiled by itself', async t => {
  const view = shop(t, { core: undefined, sea: 'javac' }); view.start({ isLate: true }); view.log(); assert.equal(await view.run({ full: true, uris: [view.uriOf('core')] }), 1); assert.equal(await view.run(), 1); assert.deepEqual([view.log(), view.state.get('sea').classes], [['full core', 'full all', 'sea disabled', 'full all'], true]);
});

test('an engine that does not even answer a stop: the next build waits for it and leads to the question', async t => {
  const view = shop(t, { core: undefined, dock: 'good' }); view.start(); await view.builds.given(); view.log(); view.client.sendRequest = method => method === 'java/buildWorkspace' ? new Promise(() => {}) : Promise.resolve([]);
  const how = stopper(); void view.run({ cancellation: how.token }).catch(() => {}); await wait(5); how.stop(); assert.equal(view.shown.length, 0); const second = stopper(), next = view.run({ cancellation: second.token }); await until(() => view.shown.length === 1); assert.equal(view.shown[0][0], 'The Java engine stopped responding. A build in it does not end.');
  second.stop(); await assert.rejects(next, { code: -32800 });
});

test('an engine that is gone holds nobody up, whatever it had left to do', async () => {
  const memory = new Map([['rocketbrain.java.processorsOff.v1', { sea: 'stamp' }]]), vscode = { workspace: { workspaceFolders: [{ uri: { scheme: 'file', fsPath: os.tmpdir() } }] }, window: {} };
  const builds = createEngineBuilds(vscode, { server: () => undefined, memory: { get: key => memory.get(key), update: async () => {} }, output: { appendLine() {}, error() {} }, restart: async () => {}, patience: 40 }); builds.starting({ java: {} });
  assert.equal(await builds.wait(Promise.resolve('over')), 'over'); await builds.given();
});

test('two builds at the same time go one after the other, so that each finds the modules that its log named', async t => {
  const view = shop(t, { core: undefined, sea: 'javac' }); view.start(); view.log(); const { sendRequest } = view.client; view.client.sendRequest = async (...given) => { const answer = await sendRequest(...given); await wait(5); return answer; };
  assert.deepEqual(await Promise.all([view.run({ full: true }), view.run({ full: true })]), [1, 1]); assert.deepEqual([view.log(), view.shown.length], [['full all', 'sea disabled', 'full all', 'full all'], 1]);
});

test('a build that fails for another reason switches nothing off, and says which module it was', async t => {
  const plain = shop(t, { core: 'good', sea: undefined }); plain.start(); plain.log(); const { sendRequest } = plain.client; plain.client.sendRequest = (method, params) => method === 'java/buildWorkspace' ? Promise.resolve(0) : sendRequest(method, params);
  assert.equal(await plain.run({ full: true }), 0); assert.deepEqual([plain.log(), plain.shown, plain.builds.failureText()], [[], [], undefined]);
  // With processors that are not to blame: they are needed, so they are switched on again, and it is not tried a second time.
  const view = shop(t, { core: undefined, sea: 'broken' }); view.start(); view.log();
  assert.equal(await view.run({ full: true }), 0); assert.deepEqual(view.log(), ['full all', 'sea disabled', 'full all', 'sea enabled']); assert.deepEqual([view.shown, view.kept(), view.builds.failureText()], [[], [], 'sea was not compiled. The Java output has the reason.']);
  assert.equal(await view.run(), 0, 'a build of changes would say that all is well'); assert.deepEqual(view.log(), ['full all']);
  // One of two is helped.
  const both = shop(t, { sea: 'javac', dock: 'broken' }); both.start(); both.log(); assert.equal(await both.run({ full: true }), 0); assert.deepEqual(both.log(), ['full all', 'sea disabled', 'dock disabled', 'full all', 'dock enabled']);
  assert.deepEqual([both.kept(), both.shown.map(([text]) => text), both.builds.failureText()], [['sea'], [OFF('sea')], 'dock was not compiled. The Java output has the reason.']);
});

test('a build that was stopped while a module is compiled again leaves its processors as they were', async t => {
  const view = shop(t, { core: undefined, sea: 'javac' }); view.start(); view.log(); const how = stopper(), { sendRequest } = view.client;
  view.client.sendRequest = (method, params, token) => { if (method === 'java/buildWorkspace' && view.client.asked.includes('sea disabled')) { how.stop(); return Promise.reject(Object.assign(Error('cancelled'), { code: -32800 })); } return sendRequest(method, params, token); };
  await assert.rejects(view.run({ full: true, cancellation: how.token }), { code: -32800 }); await until(() => view.state.get('sea').on); assert.deepEqual([view.kept(), view.shown], [[], []]);
});

test('Maven switches the processors on again with each start and reload: they go off before the engine builds by itself', async t => {
  const view = shop(t, { core: undefined, dock: 'good', sea: 'javac' }); view.start(); await view.builds.given(); await view.run({ full: true }); const { shown } = view;
  view.open(); view.start(); assert.deepEqual(view.log(), ['own off'], 'this start does not build by itself'); assert.equal(view.state.get('sea').on, true);
  await view.builds.given(); assert.deepEqual(view.log(), ['sea disabled', 'full sea', 'own on']); assert.equal(view.state.get('sea').classes, true); assert.equal(shown.length, 1, 'no second notification'); assert.ok(view.lines.some(line => line.startsWith('The annotation processors of sea stay switched off')));
  await view.builds.given(); assert.deepEqual(view.log(), []);
  // Somebody builds before the projects were read.
  view.start(); view.log(); assert.equal(await view.run({}), 1); assert.deepEqual(view.log(), ['sea disabled', 'full sea', 'own on', 'changes all']);
  await view.builds.given(); const over = await view.builds.beforeImport(); assert.deepEqual(view.log(), ['own off']); view.state.get('sea').on = true; over(); await view.builds.given(); assert.deepEqual(view.log(), ['sea disabled', 'full sea', 'own on']);
  // Nothing of this where no module was switched off.
  const calm = shop(t, { core: undefined, dock: 'good' }); calm.start(); assert.equal(calm.client.isOwnBuilding(), true); calm.log(); assert.equal(await calm.builds.beforeImport(), undefined); await calm.builds.given(); assert.deepEqual(calm.log(), []);
});

test('another build file gives the processors one more try, for Gradle as well, which leaves them off by itself', async t => {
  for (const gradle of [false, true]) {
    const kinds = { core: undefined, sea: 'javac' }, view = shop(t, kinds, { gradle }); view.start(); await view.builds.given(); await view.run({ full: true }); assert.deepEqual(view.kept(), ['sea']);
    kinds.sea = 'good'; fs.appendFileSync(view.buildFile('sea'), gradle ? '// newer' : '<!-- newer -->'); view.start(); assert.equal(view.state.get('sea').on, !gradle); view.log(); await view.builds.given();
    assert.deepEqual(view.log(), [...gradle ? ['sea enabled'] : [], 'full sea', 'own on']); assert.deepEqual([view.kept(), view.state.get('sea').on, view.state.get('sea').classes], [[], true, true]);
    // The next one cannot run either; one message for a module is enough.
    kinds.sea = 'javac'; await view.run({ full: true }); fs.appendFileSync(path.join(view.root, gradle ? 'settings.gradle' : 'pom.xml'), '\n'); view.start(); view.log(); await view.builds.given();
    assert.deepEqual(view.log(), [...gradle ? ['sea enabled'] : [], 'full sea', 'sea disabled', 'full sea', 'own on']); assert.deepEqual([view.kept(), view.shown.length], [['sea'], 1]);
  }
});

test('the settings leave the processors of Gradle projects off, whatever its build files say', async t => {
  const kinds = { core: undefined, sea: 'javac' }; let isWanted = true; const view = shop(t, kinds, { gradle: true, gradleWanted: () => isWanted }); view.start(); await view.builds.given(); await view.run({ full: true });
  isWanted = false; kinds.sea = 'good'; fs.appendFileSync(view.buildFile('sea'), '// newer'); view.log(); await view.builds.given(); assert.deepEqual([view.log(), view.state.get('sea').on, view.kept()], [[], false, ['sea']]);
  // The try is still to come when they are allowed again.
  isWanted = true; await view.builds.given(); assert.deepEqual([view.log(), view.state.get('sea').on, view.kept()], [['sea enabled', 'full sea'], true, []]);
});

// Measured with Gradle 9.1.0: it generates into a folder that the module compiles, as with QueryDSL, and the engine generated the same class into a folder of its own.
test('a Gradle module whose source folder has the generated classes already is compiled without its processors', async t => {
  const entries = root => ['src/main/java', 'build/generated/querydsl', 'bin/generated-sources/annotations'].map(name => ({ kind: 3, path: path.join(root, ...name.split('/')) }));
  const made = (view, name) => { const folder = path.join(view.root, name, 'build', 'generated', 'querydsl', 'sea'); fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, 'QShip.java'), ''); };
  const TWICE = 'Gradle generates into a source folder of sea, and the Java engine generated the same classes once more. So the annotation processors were switched off in the engine. Build it with Gradle to run them.';
  const view = shop(t, { core: 'good', sea: 'twice' }, { gradle: true, entries }); made(view, 'sea'); view.start(); await view.builds.given(); view.log();
  assert.equal(await view.run(), 1); assert.deepEqual(view.log(), ['changes all', 'sea disabled', 'full all']); assert.deepEqual([view.shown, view.kept(), view.said], [[[TWICE, 'Open Log']], ['sea'], ['Compiling sea again without annotation processors', TWICE]]);
  view.open(); view.start(); view.log(); await view.builds.given(); assert.equal(await view.run({ full: true }), 1); assert.deepEqual([view.log(), view.shown.length], [['own on', 'full all'], 1], 'the next window begins without them');
  // Only one module is built, and the other one has them twice.
  const part = shop(t, { core: 'good', sea: 'twice' }, { gradle: true, entries }); made(part, 'sea'); part.start(); part.log(); const { sendRequest } = part.client; part.client.sendRequest = async (method, params, token) => { const answer = await sendRequest(method, params, token); return method === 'java/buildProjects' && params.identifiers.length === 1 ? 2 : answer; };
  assert.equal(await part.run({ uris: [part.uriOf('core')] }), 1); assert.deepEqual(part.log(), ['changes core', 'sea disabled', 'full core+sea']);
  // Errors in the project with a generated folder that nothing else compiles: the processors are needed.
  const other = shop(t, { core: 'good', sea: 'twice' }, { gradle: true, entries }); other.start(); other.log(); assert.equal(await other.run({ full: true }), 2); assert.deepEqual([other.log(), other.shown, other.state.get('sea').on], [['full all'], [], true]);
});

test('a processor that never ends: Stop, the next build leads to the question, and the engine starts again without it', async t => {
  const view = shop(t, { core: undefined, dock: 'good', nap: 'endless' }), first = stopper(); view.start(); view.log();
  const waits = view.run({ cancellation: first.token }); await wait(120); assert.deepEqual(view.shown, [], 'a long build alone is no reason to ask'); first.stop(); await assert.rejects(waits, { code: -32800 });
  // It says something: it only takes its time.
  const second = view.run(); second.catch(() => {}); for (let left = 8; left--;) { await wait(20); view.builds.progress({ task: 'Building', subTask: 'Compiling core/src/main/java/core' }); } assert.deepEqual(view.shown, []);
  // The real engine named the module before the one that it was stuck in: words that come close together are left out.
  view.builds.progress({ task: 'Building', subTask: 'Cleaning output folder for dock' }); view.builds.progress({ task: 'Publish Diagnostics' });
  view.answer = (text, [button]) => button === 'Restart Java Engine' ? button : undefined; await until(() => view.shown.length); assert.deepEqual(view.shown[0], ['The Java engine stopped responding. A build in it does not end.', 'Restart Java Engine']);
  await assert.rejects(second, { code: -32097 }); await until(() => view.restarts.length === 1); assert.deepEqual(view.client.asked, ['own off']); assert.equal(await view.run(), 1);
  // The build that did not end is asked for once more before the engine builds by itself: another processor may hang in it.
  assert.deepEqual(view.log().slice(1), ['nap disabled', 'full nap', 'changes all', 'own on', 'changes all'], 'only the module whose classes are missing'); assert.deepEqual([view.shown.at(-1)[0], view.kept(), view.state.get('dock').on], [STUCK('nap'), ['nap'], true]);
  // The next window does not get stuck at its start.
  await view.builds.given(); view.open(); view.start(); await view.builds.given(); assert.deepEqual(view.log(), ['own off', 'nap disabled', 'full nap', 'own on']); assert.equal(await view.run(), 1);
});

// Measured with the real engine: a file was saved while the project was reloaded, the projects were read for that, and the module had no class afterwards.
test('a reading of the projects during an import does not let the engine build before the import is over', async t => {
  const view = shop(t, { core: undefined, sea: 'javac' }); view.start(); await view.builds.given(); await view.run({ full: true }); view.log();
  const over = await view.builds.beforeImport(); await view.builds.given(); assert.deepEqual(view.log(), ['own off']); view.state.get('sea').on = true; view.state.get('sea').isKnown = false; over(); await until(() => view.client.isOwnBuilding());
  assert.deepEqual([view.log(), view.state.get('sea').classes], [['sea disabled', 'full sea', 'own on'], true]);
  // The import begins while that work is going on: it is done again.
  view.open(); view.start(); view.log(); const work = view.builds.given(), next = await view.builds.beforeImport(); await work; assert.equal(view.client.isOwnBuilding(), false); view.state.get('sea').on = true; next(); await view.builds.given(); assert.deepEqual([view.client.isOwnBuilding(), view.state.get('sea').on, view.state.get('sea').classes], [true, false, true]);
  // An import that never comes to an end holds no build up for good.
  await view.builds.beforeImport(); assert.equal(await view.run(), 1); assert.equal(view.client.isOwnBuilding(), true);
});

test('who builds before the projects are read waits for that, as the engine has them and their processors only then', async t => {
  const view = shop(t, { core: undefined, sea: 'javac' }, { patience: 2000 }); view.start(); await view.builds.given(); await view.run({ full: true }); view.open(); view.start(); view.state.get('sea').on = false; view.log(); let isOver = false;
  const run = view.run({ full: true }); void run.then(() => { isOver = true; }); await wait(150); assert.deepEqual([view.log(), isOver], [[], false]); view.state.get('sea').on = true; await view.builds.given(); assert.equal(await run, 1); assert.deepEqual(view.log(), ['sea disabled', 'full sea', 'own on', 'full all']);
  // So does what is asked before a build, as that looks for modules without classes.
  view.open(); view.start(); let isKnown = false; const asked = view.builds.wait(Promise.resolve('first')); void asked.then(() => { isKnown = true; }); await wait(50); assert.equal(isKnown, false); await view.builds.given(); assert.equal(await asked, 'first');
  // Stop ends that as well.
  view.open(); view.start(); view.log(); const how = stopper(), next = view.run({ cancellation: how.token }); await wait(10); how.stop(); await assert.rejects(next, { code: -32800 }); assert.deepEqual(view.log(), []);
});

test('Maven takes a changed build file in after the first reading: the module gets its other try then, and stays compiled', async t => {
  const view = shop(t, { core: undefined, sea: 'javac' }); view.start(); await view.builds.given(); await view.run({ full: true }); fs.appendFileSync(view.buildFile('sea'), '<!-- newer -->');
  view.open(); view.start(); view.state.get('sea').on = false; view.log(); await view.builds.given(); assert.deepEqual([view.log(), view.kept()], [['own on'], ['sea']]);
  view.state.get('sea').on = true; await view.builds.given(); assert.deepEqual(view.log(), ['full sea', 'sea disabled', 'full sea']); assert.deepEqual([view.kept(), view.state.get('sea').classes], [['sea'], true]); await view.builds.given(); assert.deepEqual(view.log(), []);
});

// Measured with the real engine: it began the build at its start, before it had said a word, and the window showed nothing but its analysis.
test('a window that was closed while a build did not end: the next one builds only when it can be asked, and the question comes', async t => {
  const view = shop(t, { core: undefined, nap: 'endless' }); view.start(); await until(view.isMarked); await view.builds.given(); assert.equal(view.isMarked(), false);
  view.builds.progress({ task: 'Building', subTask: 'Cleaning output folder for nap', complete: false }); await until(view.isMarked); view.open(); view.start(); assert.deepEqual(view.log(), ['own off']);
  view.answer = (_text, buttons) => buttons.find(button => button === 'Restart Java Engine'); void view.builds.given(); await until(() => view.restarts.length === 1); assert.equal(view.shown[0][0], 'The Java engine stopped responding. A build in it does not end.');
  await view.builds.given(); assert.deepEqual([view.kept(), view.shown[1][0], view.isMarked()], [['nap'], STUCK('nap'), false]); assert.equal(await view.run(), 1);
  // A build that ended leaves no mark, and one that was cut short leaves nobody without processors.
  const calm = shop(t, { core: 'good' }); calm.start(); await calm.builds.given(); calm.builds.progress({ task: 'Building', complete: false }); await until(calm.isMarked); calm.builds.progress({ task: 'Building', complete: true }); assert.equal(calm.isMarked(), false);
  calm.builds.progress({ task: 'Building', complete: false }); await until(calm.isMarked); calm.open(); calm.start(); await calm.builds.given(); assert.deepEqual([calm.log(), calm.shown, calm.kept(), calm.isMarked()], [['own off', 'changes all', 'own on'], [], [], false]);
  const { sendRequest } = calm.client; calm.client.sendRequest = async (...given) => { await wait(60); return sendRequest(...given); }; const run = calm.run(); await until(calm.isMarked); await run; assert.equal(calm.isMarked(), false);
});

test('the question is answered when the build is over after all: the engine starts again, and no processor is switched off', async t => {
  const view = shop(t, { core: undefined, dock: 'good' }); view.start(); await view.builds.given(); let press; view.answer = () => new Promise(resolve => { press = resolve; }); const { sendRequest } = view.client; let isSlow = true;
  view.client.sendRequest = (method, params, token) => isSlow && method === 'java/buildWorkspace' ? new Promise((resolve, reject) => { token?.onCancellationRequested(() => reject(Object.assign(Error('cancelled'), { code: -32800 }))); setTimeout(() => resolve(1), 150); }) : sendRequest(method, params, token);
  const how = stopper(), run = view.run({ cancellation: how.token }); await wait(5); how.stop(); await assert.rejects(run); assert.equal(await view.run(), 1); assert.equal(view.shown.length, 1); isSlow = false; press('Restart Java Engine'); await until(() => view.restarts.length === 1); await view.builds.given();
  assert.deepEqual([view.shown.length, view.kept(), view.state.get('dock').on], [1, [], true]);
});

test('the engine gets stuck once more: then no module keeps its processors, and the question names the programs that run', async t => {
  const kinds = { doze: 'good', dock: 'good', nap: 'endless' }, view = shop(t, kinds); view.runs = true; view.start(); view.log();
  const how = stopper(), run = view.run({ cancellation: how.token }); await wait(10); how.stop(); await assert.rejects(run, { code: -32800 }); view.answer = (_text, buttons) => buttons[0]; view.run().catch(() => {}); await until(() => view.restarts.length === 1); assert.match(view.shown[0][0], /Restarting it ends the programs that are running\.$/u); view.log();
  await view.builds.given(); assert.deepEqual([...view.state.values()].map(one => one.on), [true, true, false]); assert.equal(await view.run({ full: true }), 1);
  // Nobody has to press Stop first for the second one.
  kinds.doze = 'endless'; view.run({ full: true }).catch(() => {}); await until(() => view.restarts.length === 2); await view.builds.given();
  assert.deepEqual([...view.state.values()].map(one => one.on), [false, false, false]); assert.deepEqual(view.kept(), ['dock', 'doze', 'nap']); assert.equal(await view.run(), 1);
});

test('an engine that got stuck in a build of changes leaves no module without classes, so all of them lose their processors', async t => {
  const kinds = { core: undefined, dock: 'good', nap: 'good' }, view = shop(t, kinds); view.start(); await view.run({ full: true }); view.log(); kinds.nap = 'endless';
  const { sendRequest } = view.client; view.client.sendRequest = (method, params, token) => method === 'java/buildWorkspace' ? new Promise((_resolve, reject) => token?.onCancellationRequested(() => reject(Object.assign(Error('cancelled'), { code: -32800 })))) : sendRequest(method, params, token);
  const how = stopper(), run = view.run({ cancellation: how.token }); how.stop(); await assert.rejects(run); view.answer = (_text, buttons) => buttons[0]; view.run().catch(() => {}); await until(() => view.restarts.length === 1); await view.builds.given();
  assert.deepEqual([view.kept(), view.shown[1][0]], [['dock', 'nap'], STUCK('dock, nap')]); assert.equal(await view.run(), 1);
});

test('a module of tests has its classes elsewhere: it is none that hangs, and one whose tests hang is', async t => {
  const entries = (folder, name) => [['src/main/java', 'classes'], ['src/test/java', 'test-classes']].map(([source, output]) => ({ kind: 3, path: path.join(folder, source), output: path.join(folder, 'target', output) })).concat({ kind: 1, path: `${name}.jar` }), write = (view, name, ...files) => { for (const file of files) { const full = path.join(view.root, name, file); fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, ''); } };
  const kinds = { checks: 'good', dock: 'good', nap: 'good' }, view = shop(t, kinds, { entries }); view.start(); await view.builds.given(); await view.run({ full: true });
  write(view, 'checks', 'src/test/java/ChecksTest.java', 'target/test-classes/ChecksTest.class'); write(view, 'dock', 'src/main/java/Dock.java'); write(view, 'nap', 'src/main/java/Nap.java', 'src/test/java/NapTest.java'); fs.rmSync(path.join(view.root, 'checks/target/classes'), { recursive: true });
  kinds.nap = 'endless'; view.answer = (_text, buttons) => buttons[0]; const how = stopper(), run = view.run({ full: true, cancellation: how.token }); await until(() => view.state.get('nap').classes === false); write(view, 'nap', 'target/classes/Nap.class'); how.stop(); await assert.rejects(run); view.run().catch(() => {}); await until(() => view.restarts.length === 1); await view.builds.given(); assert.deepEqual(view.kept(), ['nap']);
});

test('many modules are named by the first of them, and the log has all', async t => {
  const view = shop(t, { a: 'javac', b: 'javac', c: 'javac', d: 'javac', e: 'javac' }); view.start(); await view.run({ full: true }); assert.equal(view.shown[0][0], 'The annotation processors of a, b, c and 2 more cannot run in the Java engine and were switched off. Build these modules with Maven or Gradle to run them.'); assert.ok(view.lines.includes('They are a, b, c, d, e.'));
});

test('an engine that hangs before the projects are read brings the question without a build, and only when it says nothing at all', async t => {
  const view = shop(t, { core: undefined, nap: 'endless' }); view.start(); view.log(); const building = subTask => view.builds.progress({ task: 'Building', subTask, complete: !subTask });
  view.builds.progress({ task: 'Importing Maven project(s)', subTask: 'Reading core' }); await wait(80); view.builds.unanswered(); building('Compiling core/src/main/java/core'); building(); await wait(80); view.builds.unanswered(); assert.deepEqual(view.shown, [], 'it does not build');
  building('Cleaning output folder for nap'); await wait(30); view.builds.unanswered(); assert.deepEqual(view.shown, [], 'it said something a moment ago');
  await wait(50); view.answer = (_text, buttons) => buttons[0]; view.builds.unanswered(); view.builds.unanswered(); assert.equal(view.shown.length, 1); await until(() => view.restarts.length === 1); await view.builds.given(); assert.deepEqual(view.kept(), ['nap']);
  // Left alone, it comes again when somebody wants to build and the projects are still not there.
  const other = shop(t, { nap: 'endless' }); other.start(); other.builds.progress({ task: 'Building', subTask: 'Analyzing sources', complete: false }); await wait(80); other.builds.unanswered(); assert.equal(other.shown.length, 1); await wait(10); void other.builds.wait(new Promise(() => {})); await until(() => other.shown.length === 2);
});

test('the question can be left alone, and each build that waits asks it once', async t => {
  const view = shop(t, { nap: 'endless' }); view.start(); const how = stopper(), run = view.run({ cancellation: how.token }); how.stop(); await assert.rejects(run);
  const next = stopper(), again = view.run({ cancellation: next.token }); again.catch(() => {}); await wait(250); assert.equal(view.shown.length, 1); next.stop(); await assert.rejects(again);
  view.run().catch(() => {}); await until(() => view.shown.length === 2); assert.deepEqual(view.restarts, []); view.client.end();
  // Work in the background that a build has to wait for can be the one that hangs (processor-start.js).
  const other = shop(t, { core: 'good' }); other.start(); const never = new Promise(() => {}), given = stopper(); void other.builds.wait(new Promise(resolve => given.token.onCancellationRequested(resolve)), given.token); given.stop(); await wait(5);
  void other.builds.wait(never); await until(() => other.shown.length === 1);
});

test('work that is over at once before the build does not hide that the engine hangs, and a build that ended in spite of Stop is none that hangs', async t => {
  const view = shop(t, { nap: 'endless' }); view.start(); const how = stopper(), run = view.run({ cancellation: how.token }); how.stop(); await assert.rejects(run);
  // So it goes in index.js: the work of processor-start.js comes first.
  await view.builds.wait(Promise.resolve()); view.run().catch(() => {}); await until(() => view.shown.length === 1); view.client.end();
  const calm = shop(t, { core: 'good' }); calm.start(); const late = stopper(), { sendRequest } = calm.client; calm.client.sendRequest = async (method, params, token) => { late.stop(); return sendRequest(method, params, token); };
  assert.equal(await calm.run({ cancellation: late.token }), 1); calm.client.sendRequest = async (method, params, token) => { await wait(200); return sendRequest(method, params, token); }; assert.equal(await calm.run(), 1); assert.deepEqual(calm.shown, []);
});

test('a module without classes is not forgotten by a build that was stopped, or by one of another module', async t => {
  const view = shop(t, { core: undefined, sea: 'broken' }); view.start(); await view.run({ full: true }); view.log(); const how = stopper(), { sendRequest } = view.client;
  view.client.sendRequest = () => { how.stop(); return Promise.reject(Object.assign(Error('cancelled'), { code: -32800 })); }; await assert.rejects(view.run({ full: true, cancellation: how.token })); view.client.sendRequest = sendRequest;
  assert.equal(await view.run({ full: true, uris: [view.uriOf('core')] }), 1); assert.equal(await view.run(), 0); assert.deepEqual(view.log(), ['full core', 'full all']);
});

test('the open files with errors are looked at again before a build answers, unless it was stopped', async t => {
  const view = shop(t, { core: 'good' }); view.start(); view.wrong(); view.log(); await view.run({ full: true }); await view.run(); assert.deepEqual(view.log(), ['full all', 'look again', 'changes all', 'look again']);
  const { sendRequest } = view.client; view.client.sendRequest = (method, params) => params?.command === 'java.project.refreshDiagnostics' ? Promise.reject(Error('no')) : sendRequest(method, params); assert.equal(await view.run(), 1, 'what goes wrong there is no failure of the build');
  const how = stopper(); view.client.sendRequest = (method, params) => params?.command === 'java.project.refreshDiagnostics' ? new Promise(() => {}) : sendRequest(method, params); const run = view.run({ cancellation: how.token }); await wait(10); how.stop(); assert.equal(await run, 1);
});

test('an engine that does not go by itself is ended before the next one starts', async t => {
  const child = code => { const made = spawn(process.execPath, ['-e', code], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }); t.after(() => made.kill()); return new Promise(resolve => made.stdout.once('data', () => resolve(made))); };
  const stays = await child('console.log(1);setInterval(()=>{},1000)'); let start = Date.now(); await endProcess(stays, { patience: 100 }); assert.ok(stays.exitCode !== null || stays.signalCode !== null); assert.ok(Date.now() - start >= 95);
  const goes = await child('console.log(1);process.stdin.once("data",()=>process.exit(0));setInterval(()=>{},1000)'); goes.stdin.write('x'); start = Date.now(); await endProcess(goes, { patience: 20000 }); assert.equal(goes.exitCode, 0); assert.ok(Date.now() - start < 15000);
  await endProcess(goes); await endProcess(undefined);
});
