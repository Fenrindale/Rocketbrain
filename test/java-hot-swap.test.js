'use strict';

// Reload Changed Classes and Settings > Debugger > HotSwap (src/java/hot-swap.js, docs/desktop-05960-debugger-settings.md), without a program.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createHotSwap } = require('../src/java/hot-swap');

const infoOf = (name, state = 'running', more = {}) => ({ session: { id: name, name, type: 'rocketbrain-java', configuration: { mainClass: 'demo.' + name, projectName: 'shop' }, async customRequest(request) { more.asked?.push([name, request]); if (more.refuses) return { errorMessage: 'add method not implemented' }; return { changedClasses: ['demo.Shelf', 'demo.' + name] }; }, ...more.session }, state, buildVersion: 0, appliedVersion: 0, hcrEvents: [], ...more.info });
function made({ infos = [infoOf('Main')], settings = {}, desktop = true, answer, dirty = [], active = 'Main', fails } = {}) {
  const said = [], updates = [], builds = [], saved = [], sessions = new Map(infos.map(info => [info.session.id, info]));
  const vscode = { debug: { activeDebugSession: active && { id: active } }, ConfigurationTarget: { Global: 1 }, workspace: { textDocuments: dirty, async saveAll() { saved.push(true); for (const item of dirty) item.isDirty = false; }, getConfiguration: () => ({ get: (name, usual) => settings[name] ?? usual, async update(...args) { updates.push(args); settings[args[0]] = args[1]; } }) },
    commands: { async executeCommand(command, ...args) { said.push([command.split('.').at(-1), ...args]); return command.endsWith('reloadClasses') ? answer : undefined; } } };
  const swap = createHotSwap(vscode, { sessions, debugType: 'rocketbrain-java', ensureTrusted() {}, output: { appendLine() {} }, desktop, async build(options) { builds.push(options); if (fails) throw Error('The build failed.'); }, pause: async () => {} });
  return { swap, said, updates, builds, saved, sessions, settings };
}

test('the changed classes are built and given to the program that has the focus, also while it runs', async () => {
  const asked = [], one = infoOf('Main', 'running', { asked }), two = infoOf('Other', 'stopped', { asked }), { swap, said, builds, saved } = made({ infos: [one, two], dirty: [{ languageId: 'java', isDirty: true }] }); one.buildVersion = 2;
  assert.deepEqual((await swap.hotCodeReplace()).changedClasses, ['demo.Shelf', 'demo.Main']);
  assert.deepEqual([asked, builds, saved.length, one.appliedVersion, one.lastHcrResult.success, one.reloading], [[['Main', 'redefineClasses']], [{ mainClass: 'demo.Main', projectName: 'shop' }], 1, 2, true, false]);
  assert.deepEqual(said, [['hotSwap', true, undefined], ['hotSwap', false, true]], 'the editors turn until it is over');
  // Without a program in front, as with the button of the bar, all of them get the classes.
  const all = made({ infos: [infoOf('Main', 'running', { asked }), infoOf('Other', 'stopped', { asked })], active: null }); asked.length = 0;
  assert.deepEqual((await all.swap.hotCodeReplace()).changedClasses, ['demo.Shelf', 'demo.Main', 'demo.Other']); assert.deepEqual([asked.length, all.builds.length], [2, 1]);
  // Build project before reloading classes.
  const quick = made({ settings: { 'hotSwap.buildFirst': false } }); await quick.swap.hotCodeReplace(); assert.deepEqual(quick.builds, []);
});

test('what stands against a reload is said', async () => {
  const refused = (options, pattern, id) => assert.rejects(made(options).swap.hotCodeReplace(id), pattern);
  await refused({ settings: { hotCodeReplace: 'never' } }, /disabled/u); await refused({ infos: [] }, /Debug a Java program/u); await refused({}, /Debug a Java program/u, 'Gone');
  await refused({ infos: [infoOf('Main', 'starting')] }, /Debug a Java program/u); await refused({ infos: [infoOf('Main', 'running', { session: { configuration: { noDebug: true } } })] }, /Debug a Java program/u);
  await refused({ infos: [infoOf('Main', 'running', { info: { reloading: true } })] }, /already running/u); await refused({ desktop: false, dirty: [{ languageId: 'java', isDirty: true }] }, /Save Java source changes/u);
  const { swap, said, sessions } = made({ fails: true }); await assert.rejects(swap.hotCodeReplace(), /build failed/u); assert.deepEqual([said.at(-1), sessions.get('Main').lastHcrResult], [['hotSwap', false, false], { success: false, error: 'The build failed.' }]);
  await refused({ infos: [infoOf('Main', 'running', { refuses: true })] }, /JVM rejected hot code replacement: add method/u);
  // A program that has not stopped yet is one that runs.
  assert.equal((await made({ infos: [infoOf('Main', 'starting', { info: { started: true } })] }).swap.hotCodeReplace()).success, true);
});

test('a build gives its classes to the programs as the setting says, and the question can change the setting', async () => {
  const run = async (options, state = 'succeeded') => { const asked = [], info = infoOf('Main', 'running', { asked }), own = made({ infos: [info], ...options }); if (options.changed !== false) info.buildVersion = 1; own.swap.builds.started(); await own.swap.builds.ended(state); return { ...own, asked, questions: own.said.filter(([name]) => name === 'reloadClasses') }; };
  const always = await run({ settings: { 'hotSwap.afterBuild': 'always' } }); assert.deepEqual([always.asked.length, always.builds, always.questions], [1, [], []]); assert.deepEqual(always.said.slice(0, 2), [['hotSwap', true, undefined], ['hotSwap', false, undefined]]);
  const never = await run({ settings: { 'hotSwap.afterBuild': 'never' } }); assert.deepEqual([never.asked, never.questions], [[], []]);
  const yes = await run({ answer: { reload: true, again: true } }); assert.deepEqual([yes.asked.length, yes.questions, yes.updates], [1, [['reloadClasses', ['Main']]], []]);
  const no = await run({ answer: { reload: false, again: true } }); assert.deepEqual([no.asked, no.updates], [[], []]);
  assert.deepEqual((await run({ answer: { reload: true, again: false } })).updates, [['hotSwap.afterBuild', 'always', 1]]); assert.deepEqual((await run({ answer: { reload: false, again: false } })).updates, [['hotSwap.afterBuild', 'never', 1]]);
  // Nothing was compiled, the build failed, the window is closed or reloading is switched off: nobody is asked.
  for (const [options, state] of [[{ changed: false }], [{}, 'failed'], [{}, 'cancelled'], [{ desktop: false }], [{ settings: { hotCodeReplace: 'never' } }]]) { const quiet = await run({ answer: { reload: true, again: true }, ...options }, state); assert.deepEqual([quiet.asked, quiet.questions], [[], []], JSON.stringify([options, state])); }
  assert.deepEqual(made({ infos: [] }).swap.builds.started(), undefined);
});

test('a build without new classes asks nothing, also when the engine says that it has built', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-hot-swap-')), file = path.join(root, 'classes', 'demo', 'Main.class'), jar = path.join(root, 'lib.jar'); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, ''); fs.writeFileSync(jar, ''); const at = seconds => fs.utimesSync(file, seconds, seconds), start = Date.now(); at(start / 1000 - 60);
  const info = infoOf('Main', 'running', { session: { configuration: { classPaths: [path.join(root, 'classes'), jar, path.join(root, 'none')], modulePaths: [] } }, info: { classesAt: start } }), { swap, said } = made({ infos: [info], answer: { reload: true, again: true } });
  const questions = async () => { info.buildVersion++; await swap.builds.ended('succeeded'); return said.splice(0).filter(([name]) => name === 'reloadClasses').length; };
  assert.equal(await questions(), 0); at(start / 1000 + 5); assert.equal(await questions(), 1); assert.ok(info.classesAt >= start); at(info.classesAt / 1000 - 1); assert.equal(await questions(), 0, 'the program has them');
  // What is no class does not count.
  fs.writeFileSync(path.join(root, 'classes', 'demo', 'notes.txt'), ''); fs.utimesSync(path.join(root, 'classes', 'demo', 'notes.txt'), start / 1000 + 900, start / 1000 + 900); assert.equal(await questions(), 0);
});
