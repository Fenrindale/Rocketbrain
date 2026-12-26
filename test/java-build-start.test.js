'use strict';

// What a build looks at before the engine gets it, as far as annotation processors go (createBuildStart in src/java/engine-client.js):
// generated sources that were deleted, and a lombok.config that has changed. test/java-engine-projects.test.js has the compiled classes.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createBuildStart, createProjectChanges } = require('../src/java/engine-client');

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const GENERATED = 'target/generated-sources/annotations';

function folder(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rb-build-start-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const at = name => path.join(root, ...name.split('/')), write = name => { fs.mkdirSync(path.dirname(at(name)), { recursive: true }); fs.writeFileSync(at(name), ''); };
  return { root, at, write, remove: name => fs.rmSync(at(name), { recursive: true, force: true }) };
}
const uriOf = file => ({ scheme: 'file', fsPath: file, toString: () => file });
function rig(t, root, projects, options = {}) {
  const heard = { new: [], gone: [], changed: [] }, on = what => run => { heard[what].push(run); return { dispose() {} }; };
  const vscode = { Uri: { parse: uriOf }, workspace: { workspaceFolders: [{ uri: uriOf(root) }], createFileSystemWatcher: () => ({ onDidCreate: on('new'), onDidDelete: on('gone'), onDidChange: on('changed'), dispose() {} }) } };
  const start = createBuildStart(vscode, () => projects, { noticed: 1, passedOn: 1, ...options }); t.after(() => start.dispose());
  return { start, seen: (what, file) => heard[what].forEach(run => run(uriOf(file))), ids: uris => start.uncompiled(uris).map(project => project.id) };
}
/** A module as workbench-model.js reads it. A source folder that is not there comes without what it is for. */
function module(at, name, more = []) {
  const root = at(name), rootOf = (place, generated) => fs.existsSync(path.join(root, place)) ? { path: path.join(root, place), generated, packages: [] } : { path: path.join(root, place), unavailable: true, packages: [] };
  return { id: name, uri: root, root, outputRoots: [], libraries: [], get sourceRoots() { return [rootOf('src/main/java', false), rootOf(GENERATED, true), ...more]; } };
}
function memoryOf() { const kept = new Map(); return { get: key => kept.get(key), update: async (key, value) => { kept.set(key, structuredClone(value)); }, kept }; }

test('generated sources that were deleted ask for one build of everything', async t => {
  const { root, at, write, remove } = folder(t); for (const name of ['app', 'core']) write(`${name}/src/main/java/A.java`);
  const { start, ids } = rig(t, root, [module(at, 'app'), module(at, 'core')]), made = `app/${GENERATED}/shop/BoatMapperImpl.java`;
  assert.deepEqual(ids(), [], 'a module that never had any asks for nothing'); write(made); assert.deepEqual(ids(), []);
  // The file alone, with its folders left, or all of them; also when only the other module is built, as it needs nothing of this one.
  remove(made); assert.deepEqual([ids(), ids([at('core')]), ids([at('app')])], [['app'], [], ['app']]); remove(`app/target`); assert.deepEqual(ids(), ['app']);
  write(made); start.built(1); assert.deepEqual(ids(), []);
  // A build that did not go through has brought nothing, and one of another module is none of it.
  remove(made); start.built(0); start.built(1, [at('core')]); assert.deepEqual(ids(), ['app']);
  // The processors are switched off or have nothing to write any more: it is not asked for with each build.
  start.built(2); assert.deepEqual(ids(), []); write(made); assert.deepEqual(ids(), []); remove(made); assert.deepEqual(ids(), ['app']);
});

test('they are missed too when they were deleted while the project was closed', async t => {
  const { root, at, write, remove } = folder(t), memory = memoryOf(), projects = [module(at, 'app')], made = `app/${GENERATED}/shop/BoatMapperImpl.java`; write('app/src/main/java/A.java'); write(made);
  assert.deepEqual(rig(t, root, projects, { memory }).ids(), []); remove('app/target');
  const next = rig(t, root, projects, { memory }); assert.deepEqual(next.ids(), ['app']); next.start.built(1); assert.deepEqual(next.ids(), []);
  assert.deepEqual(rig(t, root, projects, { memory }).ids(), []); assert.deepEqual([...memory.kept.values()], [[]]);
  // What somebody else wrote there is no list.
  for (const key of memory.kept.keys()) memory.kept.set(key, { odd: true }); assert.deepEqual(rig(t, root, projects, { memory }).ids(), []);
});

test('the folder where the engine keeps the generated sources of a Gradle project counts as well', async t => {
  const { root, at, write, remove } = folder(t), place = 'bin/generated-sources/annotations', app = module(at, 'app', [{ path: at(`app/${place}`), unavailable: true, packages: [] }]), { ids } = rig(t, root, [app]);
  write(`app/${place}/shop/BoatMapperImpl.java`); assert.deepEqual(ids(), []); remove(`app/bin`); assert.deepEqual(ids(), ['app']);
});

test('a lombok.config that changes names the modules it counts for, once for all changes of a moment', async t => {
  const { root, at, write } = folder(t); for (const name of ['app', 'core']) write(`${name}/src/main/java/A.java`);
  const told = [], { seen } = rig(t, root, [module(at, 'app'), module(at, 'core'), { ...module(at, 'all'), root, buildOnly: true }], { calm: 20, configured: projects => told.push(projects.map(project => project.id)) });
  seen('changed', at('app/src/main/java/shop/lombok.config')); seen('changed', at('app/src/main/java/shop/lombok.config')); await wait(80); assert.deepEqual(told, [['app']]);
  seen('new', at('core/lombok.config')); seen('gone', at('lombok.config')); await wait(80); assert.deepEqual(told.at(-1), ['app', 'core']);
  seen('new', at('app/target/classes/lombok.config')); seen('changed', at('app/src/main/java/A.java')); await wait(80); assert.equal(told.length, 2);
});

test('what has to be done before an import is done before it goes out', async () => {
  const order = [], IMPORT = { command: 'java.project.changeImportedProjects', arguments: [['a'], [], []] };
  const changes = createProjectChanges({ settle: async () => {}, onSilence() {}, before: async () => { await wait(10); order.push('before'); } }), send = changes.asked(async (_type, param) => { order.push(param.command.split('.').at(-1)); return null; });
  await Promise.all([send('workspace/executeCommand', IMPORT), send('workspace/executeCommand', IMPORT), send('workspace/executeCommand', { command: 'java.project.getAll' })]);
  assert.deepEqual(order, ['getAll', 'before', 'changeImportedProjects', 'before', 'changeImportedProjects']);
  // The settings that are sent there go out right away, as no change is under way yet.
  const told = [], own = createProjectChanges({ settle: async () => {}, onSilence() {}, before: () => tell('workspace/didChangeConfiguration', undefined, {}) }), tell = own.told(async type => { told.push(type); });
  await own.asked(async () => { told.push('import'); return null; })('workspace/executeCommand', IMPORT); assert.deepEqual(told, ['workspace/didChangeConfiguration', 'import']);
  const failing = createProjectChanges({ settle: async () => {}, onSilence() {}, before: () => { throw Error('no'); } }); assert.equal(await failing.asked(async () => 1)('workspace/executeCommand', IMPORT), 1);
});
