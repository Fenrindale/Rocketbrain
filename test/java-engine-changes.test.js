'use strict';

// Imports and reloads of projects go to the Java engine one after the other, and are over when they are answered: src/java/index.js,
// src/java/workbench.js and src/java/engine-client.js with the real client library (helpers/engine-wire.js). The engine here does with a change what
// the real one was seen to do, its lock included. test/java-engine-reload.integration.test.js asks the real one.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: wait } = require('node:timers/promises');
const { pathToFileURL } = require('node:url');
const { startEngine } = require('./helpers/engine-wire');
const { registerBuildToolWindows, command } = require('../src/java/build-tool-windows-vscode');

const CHANGE = 'java.project.changeImportedProjects', PLAIN = /stopped responding/u;
async function until(check, time = 10_000) { for (const end = Date.now() + time; !check();) { if (Date.now() > end) throw Error('It did not happen.'); await wait(5); } }
const rejection = promise => promise.then(() => assert.fail('expected a rejection'), error => error);

/**
 * An engine with two jobs for each change. The first holds the workspace, and before it starts the second, the update, it waits for the updates that run,
 * if there are two of them. An update needs the workspace to come to its end. `update` is how long one takes, `take(given)` does the change itself.
 */
function createJobs(engine, { update = 30, take = () => wait(5) } = {}) {
  const say = async (method, params) => { try { await engine.sendNotification(method, params); } catch { /* The window is closed. */ } };
  const jobs = { sent: [], isHeld: false, updates: 0, most: 0, isLocked: false, isSilent: false, breaksOff: false }; let queue = Promise.resolve();
  const status = (type, message) => say('language/status', { type, message });
  async function updating() { jobs.updates++; jobs.most = Math.max(jobs.most, jobs.updates); await status('Message', 'Updating project configurations...'); void (async () => { await wait(update); while (jobs.isHeld || jobs.isSilent) await wait(5); jobs.updates--; await status('ProjectStatus', 'OK'); })(); }
  jobs.updating = updating;
  jobs.change = given => {
    jobs.sent.push(given); void say('language/progressReport', { id: 'job', task: 'Applying the selected build files...', totalWork: 1000, workDone: 0, complete: false });
    queue = queue.then(async () => {
      if (jobs.breaksOff) { await say('window/logMessage', { type: 1, message: 'An internal error occurred during: "Applying the selected build files...".\nengine.Problem' }); return; }
      jobs.isHeld = true; await take(given); if (jobs.updates > 1) { jobs.isLocked = true; while (jobs.updates) await wait(5); } await updating(); jobs.isHeld = false;
    }); return null;
  };
  return jobs;
}

/** The window with this engine and no workbench: only the way to the engine. */
async function engineFor(t, options, more) {
  let jobs; const run = await startEngine({ ...more, answer: (method, params) => { const [{ command: name, arguments: given } = {}] = [params].flat(); return method === 'workspace/executeCommand' ? name === CHANGE ? jobs.change(given) : name : null; } });
  jobs = createJobs(run.engine, options); t.after(() => run.stop()); return { ...run, jobs };
}

test('changes of the projects go out one at a time, whoever asks for them, and are over when they are answered', async t => {
  const { java, jobs } = await engineFor(t), order = [];
  await Promise.all([java.requestWorkspaceCommand(CHANGE, [[], ['a'], []]), java.executeWorkspaceCommand(CHANGE, [], ['b'], []), java.requestWorkspaceCommand(CHANGE, [[], [], ['c']]), java.requestWorkspaceCommand(CHANGE, [['d'], [], []])].map((answer, index) => answer.then(() => { order.push([index, jobs.updates]); })));
  assert.deepEqual(order, [[0, 0], [1, 0], [2, 0], [3, 0]]); assert.deepEqual([jobs.most, jobs.isLocked, jobs.sent.map(given => given.flat().join())], [1, false, ['a', 'b', 'c', 'd']]);
  // Everything else goes on beside a change.
  const change = java.requestWorkspaceCommand(CHANGE, [[], ['e'], []]); assert.equal(await java.requestWorkspaceCommand('engine.other', []), 'engine.other'); assert.equal(await Promise.race([change.then(() => 'over'), 'under way']), 'under way'); await change;
});

test('settings wait for the change that is under way, and the next change for the updates that they start', async t => {
  const { java, jobs, client, wire, engine } = await engineFor(t, { update: 120 }), settings = () => wire.filter(item => item.method === 'workspace/didChangeConfiguration').length, before = settings();
  const first = java.requestWorkspaceCommand(CHANGE, [[], ['a'], []]); await until(() => jobs.sent.length === 1);
  const told = client().sendNotification('workspace/didChangeConfiguration', { settings: {} }), second = java.requestWorkspaceCommand(CHANGE, [[], ['b'], []]);
  await wait(40); assert.equal(settings(), before); await first; await told; await until(() => settings() === before + 1); await second; assert.equal(jobs.most, 1);
  // Updates of the engine's own accord: the change waits until the last of them is over.
  await jobs.updating(); await jobs.updating(); assert.equal(jobs.updates, 2); await engine.sendNotification('test/nothing'); await java.requestWorkspaceCommand(CHANGE, [[], ['c'], []]);
  assert.deepEqual([jobs.isLocked, jobs.updates, jobs.sent.length], [false, 0, 3]);
});

test('a setting that is changed during a change holds nothing else up', async t => {
  const heard = [], checks = { profile: 'disabled' }, prepare = ({ vscode: { workspace } }) => { const { getConfiguration } = workspace; workspace.onDidChangeConfiguration = listener => { heard.push(listener); return { dispose() {} }; }; workspace.getConfiguration = (...given) => { const own = getConfiguration(...given); return { ...own, get: (key, fallback) => key === 'nullChecks' ? checks : own.get(key, fallback) }; }; };
  const { java, jobs, wire } = await engineFor(t, { update: 400 }, { parts: ['null-checks'], prepare }), settings = () => wire.filter(item => item.method === 'workspace/didChangeConfiguration').length, before = settings();
  let isOver = false; const change = java.requestWorkspaceCommand(CHANGE, [[], ['a'], []]).then(() => { isOver = true; }); await until(() => jobs.sent.length === 1);
  checks.profile = 'jspecify'; for (const listener of heard) listener({ affectsConfiguration: name => name === 'rocketbrain.java.nullChecks' }); await wait(20);
  assert.equal(await java.requestWorkspaceCommand('engine.other', []), 'engine.other'); assert.equal((await java.start()).state, 'running'); assert.deepEqual([isOver, settings()], [false, before], 'and the engine hears of it after the change'); await change; await until(() => settings() === before + 1); assert.equal(wire.at(-1).params.settings.java.compile.nullAnalysis.mode, 'automatic');
});

test('who gives up waits no longer, and the engine is still not asked for the next change too early', async t => {
  const { java, jobs, editor: { vscode } } = await engineFor(t, { update: 150 }), sources = [1, 2].map(() => new vscode.CancellationTokenSource());
  const [first, second] = sources.map((source, index) => java.requestWorkspaceCommand(CHANGE, [[], [`${index}`], []], source.token)), third = java.requestWorkspaceCommand(CHANGE, [[], ['2'], []]);
  await until(() => jobs.sent.length === 1); for (const source of sources) source.cancel(); assert.deepEqual((await Promise.all([first, second].map(rejection))).map(error => error.code), [-32800, -32800]); assert.equal(jobs.sent.length, 1);
  await third; assert.deepEqual([jobs.sent.map(given => given.flat().join()), jobs.most], [['0', '2'], 1], 'the second was never sent');
});

test('an import that breaks off in the engine holds nobody up', async t => {
  const { java, jobs } = await engineFor(t); await java.requestWorkspaceCommand(CHANGE, [[], ['a'], []]);
  jobs.breaksOff = true; await java.requestWorkspaceCommand(CHANGE, [['b'], [], []]); jobs.breaksOff = false; await java.requestWorkspaceCommand(CHANGE, [[], ['c'], []]); assert.equal(jobs.sent.length, 3);
});

test('an engine that ends in the middle of a change leaves nobody waiting', async t => {
  const { java, jobs, client } = await engineFor(t); await java.requestWorkspaceCommand(CHANGE, [[], ['a'], []]); jobs.isSilent = true; t.after(() => { jobs.isSilent = false; });
  const asked = [['b'], ['c']].map(given => rejection(java.requestWorkspaceCommand(CHANGE, [[], given, []]))); await until(() => jobs.sent.length === 2 && jobs.updates); client().handleConnectionClosed();
  assert.deepEqual((await Promise.all(asked)).map(error => error.message), Array(2).fill('The Java engine ended before it answered.')); assert.equal(java.getState().state, 'error'); await java.projectsSettled();
});

/** An engine that is stuck in a change, with a clock that only the test moves; `wait` still goes by the real one. `given`: what becomes of who asked. */
async function stuck(t, given) {
  let jobs; t.after(() => { t.mock.timers.reset(); if (jobs) jobs.isSilent = false; });
  const run = await engineFor(t), { java, client, engine, settle, editor: { vscode } } = run, first = client(), source = new vscode.CancellationTokenSource();
  ({ jobs } = run); await java.requestWorkspaceCommand(CHANGE, [[], ['a'], []]); jobs.isSilent = true;
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const asked = java.requestWorkspaceCommand(CHANGE, [[], ['b'], []], source.token).catch(error => error), pass = async (time, isOver = () => false) => { for (let left = time; left > 0 && !isOver(); left -= 500) { t.mock.timers.tick(500); await wait(1); } };
  await pass(2000); await settle(); assert.equal(jobs.sent.length, 2); if (given === 'gave up') source.cancel();
  // It still compiles what is typed. That is no sign of life.
  for (const task of ['Validate documents', 'Publish Diagnostics', 'Searching...', 'Background task']) { await pass(25_000); await engine.sendNotification('language/progressReport', { id: task, task, complete: true }); await settle(); }
  assert.equal(client(), first); return { ...run, asked, first, pass };
}

test('an engine that gets stuck in a change is started anew by itself, and who waits is told', async t => {
  const { java, asked, client, first, pass, editor: { shown } } = await stuck(t), next = java.requestWorkspaceCommand(CHANGE, [[], ['c'], []]).catch(error => error);
  assert.deepEqual(shown, []); await pass(60_000, () => client() !== first); assert.notEqual(client(), first); assert.match((await asked).message, PLAIN); assert.match((await next).message, PLAIN);
  assert.deepEqual(shown.filter(item => PLAIN.test(item.text)), [], 'once is enough');
});

test('a computer that slept during a change does not count that as silence', async t => {
  const { asked, client, first, jobs, pass, editor: { shown } } = await stuck(t); t.mock.timers.setTime(Date.now() + 3_600_000); await pass(100_000, () => client() !== first); assert.deepEqual([client() === first, shown], [true, []]);
  jobs.isSilent = false; await pass(5000); assert.equal(await asked, null, 'and the change goes on');
});

test('it says so itself when nobody waits any more', async t => {
  const { asked, client, first, pass, editor: { shown } } = await stuck(t, 'gave up'); assert.equal((await asked).code, -32800);
  await pass(60_000, () => client() !== first); assert.notEqual(client(), first); assert.deepEqual(shown[0], { level: 'warning', text: 'The Java engine stopped responding and is being restarted.', buttons: [] });
});

test('it asks first when programs would end with it', async t => {
  const { java, asked, client, first, pass, editor: { vscode } } = await stuck(t), asks = []; let answer; java.workbench.hasActiveRunsOrTasks = () => true;
  vscode.window.showWarningMessage = (...values) => { asks.push(values); return new Promise(resolve => { answer = resolve; }); };
  const change = () => java.requestWorkspaceCommand(CHANGE, [[], ['c'], []]).catch(error => error);
  await pass(60_000, () => asks.length); assert.match((await asked).message, PLAIN); assert.deepEqual(asks, [['The Java engine stopped responding. Restarting it ends the programs that are running.', 'Restart Java Engine']]);
  // Who asks for the next change is told as well, and asked once more when the first question is closed.
  assert.match((await change()).message, PLAIN); assert.equal(asks.length, 1); answer(undefined); await pass(5000); assert.equal(client(), first); assert.match((await change()).message, PLAIN); assert.equal(asks.length, 2);
  answer('Restart Java Engine'); await pass(20_000, () => client() !== first); assert.notEqual(client(), first);
});

const OWN = '<modelVersion>4.0.0</modelVersion><groupId>demo</groupId><artifactId>shop</artifactId><version>1</version>', PARENT = '<parent><groupId>demo</groupId><artifactId>shop</artifactId><version>1</version></parent>';
const JAVA = 'org.eclipse.jdt.core.javanature', MAVEN = 'org.eclipse.m2e.core.maven2Nature';
/** The window of a Maven build with modules, its tool window and an engine that knows what it was told to take in. */
async function shop(t, modules) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-engine-changes-'))), root = path.join(base, 'shop'), uri = place => pathToFileURL(place).href, known = new Set(), pom = path.join(root, 'pom.xml');
  t.after(() => fs.rmSync(base, { recursive: true, force: true })); fs.mkdirSync(root);
  const declare = names => fs.writeFileSync(pom, `<project>${OWN}<packaging>pom</packaging><modules>${names.map(name => `<module>${name}</module>`).join('')}</modules></project>`);
  const add = name => { const sources = path.join(root, name, 'src', 'main', 'java'); fs.mkdirSync(sources, { recursive: true }); fs.writeFileSync(path.join(sources, 'Main.java'), 'class Main {}'); fs.writeFileSync(path.join(root, name, 'pom.xml'), `<project><modelVersion>4.0.0</modelVersion>${PARENT}<artifactId>${name}</artifactId></project>`); };
  // An import passes over a build that is known, and an update brings nothing that is not.
  const takeIn = () => { if (known.has(uri(root))) return; for (const place of [root, ...[...fs.readFileSync(pom, 'utf8').matchAll(/<module>(.*?)<\/module>/gu)].map(([, name]) => path.join(root, name))]) if (fs.existsSync(path.join(place, 'pom.xml'))) known.add(uri(place)); };
  declare(modules); modules.forEach(add); takeIn();
  let jobs; const folderOf = given => given.replace(/\/$/u, ''), memory = new Map(), state = { get: (key, fallback) => memory.get(key) ?? fallback, async update(key, value) { memory.set(key, value); } };
  const answers = { [CHANGE]: given => jobs.change(given), 'java.project.getAll': given => [...known].filter(one => given?.length || one !== uri(root)), 'java.project.getClasspaths': ([one]) => ({ projectRoot: one, classpaths: [], modulepaths: [] }),
    'java.project.getSettings': ([one]) => ({ 'org.eclipse.jdt.ls.core.sourcePaths': one === uri(root) ? [] : [path.join(root, path.basename(one), 'src', 'main', 'java')], 'org.eclipse.jdt.ls.core.outputPath': path.join(root, 'target'), 'org.eclipse.jdt.ls.core.natureIds': one === uri(root) ? [MAVEN] : [JAVA, MAVEN] }) };
  const run = await startEngine({ parts: ['workbench', 'workbench-model'], context: { workspaceState: state, globalState: state, storageUri: { fsPath: path.join(base, 'storage') }, globalStorageUri: { fsPath: path.join(base, 'global') }, secrets: { async get() {}, async store() {}, async delete() {} } },
    prepare: ({ vscode }) => { const folder = { uri: vscode.Uri.file(root), name: 'shop', index: 0 }; Object.assign(vscode.workspace, { workspaceFolders: [folder], getWorkspaceFolder: () => folder, findFiles: async () => [] }); },
    answer: (method, params) => { const [{ command: name, arguments: given } = {}] = [params].flat(); return method === 'workspace/executeCommand' ? answers[name]?.(given) ?? null : null; } });
  t.after(() => run.stop()); jobs = createJobs(run.engine, { take: async ([imports, , drops]) => { for (const one of drops) known.delete(folderOf(one)); await wait(60); if (imports.length) takeIn(); } });
  const { java, editor: { vscode, commands, seen } } = run, errors = []; vscode.window.showWarningMessage = async (_text, _options, button) => button; vscode.window.showErrorMessage = async text => { errors.push(text); };
  const windows = registerBuildToolWindows(vscode, java.workbench, { appendLine() {} }); t.after(() => windows.dispose()); const names = () => java.workbench.getSnapshot().projects.map(one => one.name).sort();
  await run.engine.sendNotification('language/status', { type: 'ServiceReady', message: 'OK' }); await until(() => names().length === modules.length + 1);
  const forget = name => known.delete(uri(path.join(root, name)));
  return { ...run, root, pom, uri, jobs, errors, names, declare, add, forget, seen, press: name => commands[command('maven', name)](windows.getModel('maven').roots.find(row => row.label === 'shop')) };
}

test('Reload All Maven Projects reloads a build with its modules once', async t => {
  const { press, errors, jobs, root, uri } = await shop(t, ['core', 'web']);
  assert.equal((await press('reloadAll')).length, 3); assert.deepEqual([errors, jobs.updates], [[], 0]); assert.deepEqual(jobs.sent, [[[], [root, path.join(root, 'core'), path.join(root, 'web')].map(uri), []]]);
});

test('a reload brings a module that the engine does not have, and one whose folder is back does not come twice', async t => {
  const { press, errors, jobs, names, root, uri, declare, add, forget, seen, pom } = await shop(t, ['core', 'web']), at = name => uri(path.join(root, name));
  // Its folder was away: the engine let go of it, and the list may still have it.
  forget('core'); assert.equal((await press('reloadAll')).length, 3); assert.deepEqual([errors, names()], [[], ['core', 'shop', 'web']]); assert.deepEqual(jobs.sent.splice(0), [[[uri(pom)], [at('web')], [uri(root)]]]);
  add('tool'); declare(['core', 'web', 'tool']); assert.ok(await press('reloadAll')); assert.deepEqual([errors, names()], [[], ['core', 'shop', 'tool', 'web']]); assert.deepEqual(jobs.sent.splice(0), [[[uri(pom)], [at('core'), at('web')], [uri(root)]]]);
  // The window brings it back by itself when nobody asks for a reload. One that is asked for meanwhile waits, as the build is not there for a moment.
  const core = path.join(root, 'core'), away = path.join(root, '..', 'core'); fs.renameSync(core, away); forget('core'); seen('Delete', core); await until(() => names().length === 3);
  fs.renameSync(away, core); seen('Create', core); await until(() => jobs.sent.length === 1); assert.ok(await press('reloadAll')); assert.deepEqual([errors, names(), jobs.most], [[], ['core', 'shop', 'tool', 'web'], 1]);
});

test('a module that leaves the list while the question stands is brought back by the reload', async t => {
  const { press, errors, names, root, forget, seen, editor: { vscode } } = await shop(t, ['core', 'web']), core = path.join(root, 'core'), away = path.join(root, '..', 'core'); let asked;
  vscode.window.showWarningMessage = async (text, _options, button) => { asked = text; await until(() => names().length === 2); return button; };
  // Its folder was away for a moment. The list still has it when the button is pressed, and reads the projects again a second later.
  fs.renameSync(core, away); forget('core'); seen('Delete', core); fs.renameSync(away, core); seen('Create', core); const result = await press('reloadAll');
  assert.equal(asked, 'Reload all 3 Maven projects? Build configuration may run during import.'); assert.deepEqual([errors, names()], [[], ['core', 'shop', 'web']]); assert.ok(result?.length);
});

test('Cancel ends a reload without an error message, and other failures are still told', async t => {
  const { press, errors, jobs, editor: { vscode } } = await shop(t, ['core']), source = new vscode.CancellationTokenSource(); vscode.window.withProgress = (_options, work) => work({}, source.token);
  jobs.isSilent = true; const asked = press('reloadAll'); await until(() => jobs.updates); source.cancel(); assert.equal(await asked, null); assert.deepEqual(errors, []); jobs.isSilent = false;
  vscode.window.withProgress = () => { throw Error('It went wrong.'); }; await until(() => !jobs.updates); assert.equal(await press('reloadAll'), null); assert.deepEqual(errors, ['Maven: It went wrong.']);
});

test('while the projects are read again a second reload says so, and what changes nothing still works', async t => {
  const { press, errors, jobs, pom, editor: { vscode } } = await shop(t, ['core']), told = [], opened = []; vscode.window.showInformationMessage = async text => { told.push(text); };
  vscode.workspace.openTextDocument = async uri => uri.fsPath; vscode.window.showTextDocument = async file => { opened.push(file); return file; };
  jobs.isSilent = true; const first = press('reloadAll'); await until(() => jobs.updates); assert.equal(await press('reloadAll'), null); assert.equal(await press('openBuildFile'), pom); jobs.isSilent = false;
  assert.equal((await first).length, 2); assert.deepEqual([errors, told, opened, jobs.sent.length], [[], ['Maven: The projects are being read. Try again when that is done.'], [pom], 1]);
  assert.equal((await press('reloadAll')).length, 2, 'and afterwards it works again');
});

test('a module that the engine cannot take in does not hold a reload up for minutes', async t => {
  const { press, errors, jobs, declare, add, root } = await shop(t, ['core']); add('odd'); declare(['core', 'odd']); const { existsSync } = fs, odd = path.join(root, 'odd', 'pom.xml'), start = Date.now(), { now } = Date;
  t.mock.method(fs, 'existsSync', file => file === odd && jobs.isHeld ? false : existsSync(file)); // The clock goes fifty times as fast.
  t.mock.method(Date, 'now', () => start + (now() - start) * 50); assert.equal(await press('reloadAll'), null); assert.ok(now() - start < 3000, 'not three minutes, which are 3.6 s here'); assert.equal(jobs.sent.length, 1);
  assert.deepEqual(errors, ['Maven: The Java engine did not confirm the selected maven project model. Inspect Java output before retrying.']);
});

test('a reload that takes the engine more than three minutes is no failure while the engine says that it goes on', async t => {
  const { press, errors, jobs, names, engine, settle } = await shop(t, ['core', 'web']); let answer; jobs.isSilent = true; t.after(() => { t.mock.timers.reset(); jobs.isSilent = false; });
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] }); const asked = press('reloadAll').then(value => { answer = { value }; }), pass = async (time, isOver = () => false) => { for (let left = time; left > 0 && !isOver(); left -= 500) { t.mock.timers.tick(500); await wait(1); } };
  await pass(60_000, () => jobs.updates); assert.equal(jobs.sent.length, 1);
  for (let part = 0; part < 5; part++) { await pass(50_000); await engine.sendNotification('language/progressReport', { id: 'job', task: 'Updating project configurations', complete: false }); await settle(); }
  assert.deepEqual([answer, errors], [undefined, []]); jobs.isSilent = false; await pass(60_000, () => answer); await asked; assert.deepEqual([answer.value?.length, errors, names()], [3, [], ['core', 'shop', 'web']]);
});

test('a window that is closed during a reload does not wait for it', async t => {
  for (const isBehind of [false, true]) {
    const { java, press, jobs, uri, root } = await shop(t, ['core']); jobs.isSilent = true; t.after(() => { jobs.isSilent = false; });
    // Behind a change of somebody else the reload has not asked for its own yet.
    const other = isBehind && java.requestWorkspaceCommand(CHANGE, [[], [uri(root)], []]).catch(error => error); const asked = press('reloadAll'); await until(() => jobs.updates); await wait(100);
    const start = Date.now(), closed = java.dispose().then(() => 'closed'); assert.equal(await Promise.race([closed, wait(4000).then(() => 'still open')]), 'closed'); assert.ok(Date.now() - start < 3000); assert.equal(await asked, null); await other; assert.equal(jobs.sent.length, 1);
  }
});

test('a reload waits for a pom.xml that is just being saved', async t => {
  const { press, errors, jobs, pom, editor: { vscode } } = await shop(t, ['core']), saves = [];
  vscode.workspace.saveAll = async untitled => { saves.push(untitled); await wait(50); fs.appendFileSync(pom, `<!-- ${saves.length} -->`); return true; };
  // Without the wait the file would change while the question stands there.
  vscode.window.showWarningMessage = async (_text, _options, button) => { await wait(100); return button; };
  assert.equal((await press('reloadAll'))?.length, 2); assert.ok(await press('reload')); assert.deepEqual([errors, saves, jobs.sent.length], [[], [false, false], 2]);
});
