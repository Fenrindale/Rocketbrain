'use strict';

// The processes with the tools of a React or Vue project (src/web/kept-worker.js): one stays for a row of requests, and what it read of the
// project counts only as long as it is so on the disk and in the editor.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const files = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { rename } = require('./helpers/counted-disk');
const { cancelSource, webEditor, webProject } = require('./helpers/web-project');
const { OLD } = require('../src/disk-events');
const { keepWorkers } = require('../src/web/kept-worker');
const { inspectReactProps } = require('../src/web/react-tools');
const { registerReactWorkbench } = require('../src/web/react-vscode');
const { registerVueWorkbench } = require('../src/web/vue-vscode');

const node = process.execPath, folder = t => { const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-web-kept-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 })); return root; };
const isGone = async pid => { for (let turn = 0; turn < 100; turn++) { try { process.kill(pid, 0); } catch { return true; } await new Promise(resolve => { setTimeout(resolve, 50); }); } return false; };
const sleeper = () => { let count = 0; return async ({ time = 0, fails }) => { count++; await new Promise(resolve => { setTimeout(resolve, time); }); if (fails) throw Error('no'); return { pid: process.pid, count, folder: process.cwd() }; }; };

test('one process answers a row of requests, another key gets another one', async t => {
  const workers = keepWorkers({ label: 'Small', serve: sleeper, timeoutMs: 20000 }), root = folder(t), ask = (input, signal, key = 'a') => workers.ask({ root, key, node }, input, signal); t.after(() => workers.stop());
  const [first, second] = await Promise.all([ask({ time: 50 }), ask({})]); assert.equal(second.pid, first.pid); assert.deepEqual([first.count, second.count], [1, 2]); assert.notEqual(path.relative(root, first.folder), '', 'the folder of the project can still be moved');
  const work = new AbortController(), waiting = new AbortController(), pending = [ask({ time: 300 }, work.signal), ask({}, waiting.signal), ask({})]; work.abort(); waiting.abort(); await assert.rejects(pending[0], /cancelled/u); await assert.rejects(pending[1], /cancelled/u);
  const third = await pending[2]; assert.equal(third.pid, first.pid, 'a cancelled request does not end the process'); assert.equal(third.count, 4, 'the one that still waited was left out'); await assert.rejects(ask({}, AbortSignal.abort()), /cancelled/u);
  const other = await ask({}, undefined, 'b'); assert.notEqual(other.pid, first.pid); assert.ok(await isGone(first.pid)); await assert.rejects(ask({ fails: true }, undefined, 'b'), /exited before responding/u); assert.notEqual((await ask({}, undefined, 'b')).pid, other.pid);
});

test('a process ends when it is too slow, when nobody asks, when others are asked, and with the extension', async t => {
  const root = folder(t), ask = (workers, name, input = {}) => workers.ask({ root: path.join(root, name), key: '', node }, input);
  const slow = keepWorkers({ label: 'Small', serve: sleeper, timeoutMs: 5000 }); t.after(() => slow.stop()); const { pid } = await ask(slow, 'a'); await assert.rejects(ask(slow, 'a', { time: 60000 }), /did not respond in time/u); assert.ok(await isGone(pid)); assert.equal((await ask(slow, 'a')).count, 1);
  const idle = keepWorkers({ label: 'Small', serve: sleeper, timeoutMs: 20000, idleMs: 100 }); assert.ok(await isGone((await ask(idle, 'a')).pid));
  const few = keepWorkers({ label: 'Small', serve: sleeper, timeoutMs: 20000 }), pids = []; for (const name of ['a', 'b', 'a', 'c']) pids.push((await ask(few, name)).pid); assert.equal(pids[2], pids[0]); assert.ok(await isGone(pids[1]), 'the one that was asked longest ago'); assert.equal((await ask(few, 'a')).pid, pids[0]);
  const late = ask(few, 'a', { time: 60000 }); few.stop(); await assert.rejects(late, /cancelled/u); assert.ok(await isGone(pids[0])); assert.ok(await isGone(pids[3]));
});

test('no process ends while somebody waits for its answer, and what is too much ends afterwards', async t => {
  const root = folder(t), workers = keepWorkers({ label: 'Small', serve: sleeper, timeoutMs: 20000 }), ask = (name, input = {}, { signal, key = '' } = {}) => workers.ask({ root: path.join(root, name), key, node }, input, signal); t.after(() => workers.stop());
  const all = await Promise.all(['a', 'b', 'c', 'd'].map((name, index) => ask(name, { time: index < 2 ? 200 : 1500 }))); assert.equal(new Set(all.map(item => item.pid)).size, 4);
  assert.deepEqual([await isGone(all[0].pid), await isGone(all[1].pid)], [true, true]); assert.deepEqual([(await ask('c')).pid, (await ask('d')).pid], [all[2].pid, all[3].pid], 'the two that were asked last stay');
  // A request that was cancelled keeps its process at work, but nobody waits for that one.
  const work = new AbortController(), lost = ask('c', { time: 60000 }, { signal: work.signal }), long = ask('d', { time: 800 }); work.abort(); await assert.rejects(lost, /cancelled/u); await ask('e'); assert.ok(await isGone(all[2].pid)); assert.equal((await long).pid, all[3].pid);
  // The same project with another compiler, while the first one still answers.
  const old = ask('d', { time: 500 }), next = await ask('d', {}, { key: 'newer' }); assert.notEqual(next.pid, all[3].pid); assert.equal((await old).pid, all[3].pid); assert.ok(await isGone(all[3].pid)); assert.equal((await ask('d', {}, { key: 'newer' })).pid, next.pid);
});

const APP = 'export const one = <Card />;\n', CARD = 'export function Card(props: { name: string, count: number }) {}\n';
function react(t, settings) {
  const root = folder(t), project = webProject(root, 'react', { 'src/App.tsx': APP, 'src/Card.tsx': CARD }), editor = webEditor(root, { enableProps: true, nodePath: node, ...settings }), subscriptions = [], opened = t.mock.method(files, 'open');
  editor.vscode.extensions ??= { getExtension: () => undefined }; registerReactWorkbench({ subscriptions }, editor.vscode); t.after(() => { for (const item of subscriptions) item.dispose(); }); const document = editor.open('src/App.tsx', 'typescriptreact');
  const props = async (token = cancelSource().token) => (await editor.providers.completion.provideCompletionItems(document, document.getText().indexOf(' />') + 1, token)).map(item => `${item.label} ${item.detail}`).join(', ');
  // What a process says that was started just for this.
  const fresh = async () => { const answer = await inspectReactProps({ workspace: root, file: document.uri.fsPath, source: document.getText(), offset: document.getText().indexOf(' />') + 1, action: 'complete', nodePath: node }); return (answer?.props ?? []).map(prop => `${prop.name} ${answer.component} · ${prop.type}`).join(', '); };
  const both = async expected => { assert.equal(await props(), expected); project.log(); assert.equal(await fresh(), expected); project.log(); };
  return { ...editor, both, document, manifests: () => opened.mock.callCount(), project, props, root };
}

test('typing in a TSX file loads TypeScript once, lists the project once and reads each file once', async t => {
  const { document, manifests, project, props } = react(t); assert.equal(await props(), 'name Card · string, count Card · number'); assert.deepEqual(project.log().sort(), ['list', 'load', 'read Card.tsx', 'read tsconfig.json']); assert.equal(manifests(), 2);
  for (let turn = 1; turn <= 10; turn++) { document.type(`${APP}// ${turn}\n`); assert.equal(await props(), 'name Card · string, count Card · number'); } document.type(APP.replace('Card', 'Gone')); assert.equal(await props(), ''); document.type(APP);
  for (let turn = 0; turn < 5; turn++) { const { cancel, token } = cancelSource(), answer = props(token); cancel(); assert.equal(await answer, ''); } assert.equal(await props(), 'name Card · string, count Card · number'); assert.deepEqual(project.log(), []); assert.equal(manifests(), 2);
});

test('the props are left to the TypeScript extension once it answers', async t => {
  const { project, props, vscode } = react(t), typescript = { isActive: false }; vscode.extensions = { getExtension: id => id === 'vscode.typescript-language-features' ? typescript : undefined };
  assert.equal(await props(), 'name Card · string, count Card · number'); project.log(); typescript.isActive = true; assert.equal(await props(), ''); assert.deepEqual(project.log(), []);
});

test('the declaration of a prop is left to the TypeScript extension as well: two places of one prop would be a list', async t => {
  const page = react(t), { providers, vscode } = page, typescript = { isActive: false }; vscode.extensions = { getExtension: id => id === 'vscode.typescript-language-features' ? typescript : undefined };
  const text = APP.replace(' />', ' name="a" />'), card = page.open('src/Card.tsx', 'typescriptreact'); page.document.type(text); vscode.workspace.openTextDocument = async () => card;
  const declared = async () => (await providers.definition.provideDefinition(page.document, text.indexOf('name=') + 1, cancelSource().token)).map(({ uri, range }) => `${path.basename(uri.fsPath)} ${CARD.slice(range.start, range.end)}`);
  assert.deepEqual(await declared(), ['Card.tsx name']); page.project.log(); typescript.isActive = true; assert.deepEqual(await declared(), []); assert.deepEqual(page.project.log(), []);
});

test('the props follow every change of another file at once', async t => {
  const { app, at, both, disk, document, fire, open, project, props, root, uri } = react(t); await both('name Card · string, count Card · number'); await props(); project.log();
  disk.write('src/Card.tsx', CARD.replace('count', 'total')); assert.equal(await props(), 'name Card · string, total Card · number'); assert.deepEqual(project.log(), ['read Card.tsx']); fs.writeFileSync(path.join(root, 'src', 'Card.tsx'), CARD); await both('name Card · string, count Card · number');
  const card = open('src/Card.tsx', 'typescriptreact'); card.type(CARD.replace('count', 'typed')); assert.equal(await props(), 'name Card · string, typed Card · number', 'an edit that is not saved'); card.type(CARD.replace('count', 'saved')); card.save(); await both('name Card · string, saved Card · number'); card.type(CARD); card.isDirty = false; card.close(); await both('name Card · string, saved Card · number');
  for (const by of [app, disk]) {
    by.move('src/Card.tsx', 'other/Card.tsx'); await both(''); by.move('other', 'src/deep'); await both('name Card · string, saved Card · number'); by.move('src/deep/Card.tsx', 'src/Card.tsx'); await both('name Card · string, saved Card · number'); by.remove('src/deep');
    document.type(APP.replace('Card', 'Late')); await both(''); by.write('src/Late.tsx', 'export function Late(props: { when: Date }) {}\n'); await both('when Late · Date'); by.remove('src/Late.tsx'); await both(''); document.type(APP);
  }
  // Some programs save a file by putting another one in its place, and the editor tells of a change only.
  rename(at('src/Card.tsx'), at('Card.old')); fire('disk gone', uri(at('src/Card.tsx'))); await both(''); rename(at('Card.old'), at('src/Card.tsx')); fire('disk changed', uri(at('src/Card.tsx'))); await both('name Card · string, saved Card · number');
  await props(); project.log(); disk.write('.git/index.lock'); disk.write('src/data.json', '{}'); await props(); project.log(); disk.write('src/data.json', '[]'); await props(); await props(); assert.ok(project.log().filter(line => line === 'list').length <= 1, 'a file that is not in the project is looked for once'); disk.write('src/data.json', '[1]'); disk.remove('.git/index.lock'); await props(); assert.deepEqual(project.log(), []);
});

test('of a project on a network share, where not everything is told, the files are listed at each request by the same process', async t => {
  const { at, document, fire, project, props, root, uri, workspace } = react(t), share = file => ({ ...uri(file), authority: 'server' }); workspace.workspaceFolders[0].uri = share(root); assert.equal(await props(), 'name Card · string, count Card · number'); project.log();
  document.type(APP.replace('Card', 'Late')); assert.equal(await props(), ''); fs.writeFileSync(at('src/Late.tsx'), 'export function Late(props: { when: Date }) {}\n'); fire('disk new', share(at('src/Late.tsx'))); assert.equal(await props(), 'when Late · Date'); assert.ok(!project.log().includes('load'));
});

test('a component that comes where files.watcherExclude names its folder is known some seconds later', async t => {
  const { at, document, project, props } = react(t, { watcherExclude: { '**/src/gen/**': true, '**/node_modules/**': true } }), clock = { now: Date.now() }; t.mock.method(Date, 'now', () => clock.now); await props(); project.log(); document.type(APP.replace('Card', 'Late')); assert.equal(await props(), ''); project.log();
  fs.mkdirSync(at('src/gen')); fs.writeFileSync(at('src/gen/Late.tsx'), 'export function Late(props: { when: Date }) {}\n'); await props(); assert.deepEqual(project.log(), []); clock.now += OLD; assert.equal(await props(), 'when Late · Date'); project.log(); await props(); assert.ok(!project.log().includes('list'));
  const usual = react(t, { watcherExclude: { '**/node_modules/**': true } }); await usual.props(); usual.project.log(); clock.now += OLD; await usual.props(); assert.deepEqual(usual.project.log(), [], 'the packages are looked at anyway');
});

test('another configuration, manifest or compiler counts at the next request', async t => {
  const { at, both, disk, fire, project, props } = react(t); await props(); await props(); project.log(); disk.write('tsconfig.json', '{"compilerOptions":'); assert.equal(await props(), ''); assert.equal(await props(), ''); assert.ok(!project.log().includes('load'), 'a broken one does not end the process'); disk.write('tsconfig.json', '{"compilerOptions":{}}'); await both(''); disk.write('tsconfig.json', '{"compilerOptions":{"jsx":1}}'); await both('name Card · string, count Card · number');
  await props(); project.log(); disk.write('tsconfig.app.json', '{"compilerOptions":{"jsx":2}}'); assert.equal(await props(), 'name Card · string, count Card · number'); assert.ok(project.log().includes('read tsconfig.app.json')); disk.write('package.json', '{"dependencies":{}}'); await both(''); disk.write('package.json', '{"devDependencies":{"react":"2"}}'); await both('name Card · string, count Card · number');
  await props(); project.log(); project.tool('typescript', '1.0.1', 'lib/typescript.js', `${fs.readFileSync(at('node_modules/typescript/lib/typescript.js'), 'utf8')}// newer\n`); await props(); assert.ok(project.log().includes('load'), 'the new compiler is loaded');
  fire('configuration', { affectsConfiguration: name => name === 'rocketbrain.react' }); assert.equal(await props(), 'name Card · string, count Card · number'); assert.ok(project.log().includes('load'), 'no process stays for other settings');
  fs.mkdirSync(at('node_modules/badge')); await props(); assert.ok(project.log().includes('list'), 'a package that nobody told of'); await props(); assert.deepEqual(project.log(), []); fire('folders', {}); await props(); assert.ok(project.log().includes('load'), 'nor for other folders');
});

const VUE = '<script setup>\nconst count = 1;\n</script>\n<template>{{ count }}</template>\n';
test('definitions in a Vue file load the compiler once, and again when it is another one', async t => {
  const root = folder(t), project = webProject(root, 'vue', { 'src/App.vue': VUE }), editor = webEditor(root, { enableDefinitions: true, nodePath: node }), subscriptions = [], opened = t.mock.method(files, 'open');
  registerVueWorkbench({ subscriptions }, editor.vscode); t.after(() => { for (const item of subscriptions) item.dispose(); }); const document = editor.open('src/App.vue', 'vue');
  const target = async () => { const [found] = await editor.providers.definition.provideDefinition(document, document.getText().indexOf('{{ ') + 4, cancelSource().token) ?? []; return found && document.getText().slice(found.targetRange.start, found.targetRange.end) + ' at ' + found.targetRange.start; };
  assert.equal(await target(), 'count at 21'); assert.deepEqual(project.log(), ['compiler', 'load']); const manifests = opened.mock.callCount(); assert.equal(manifests, 3);
  for (let turn = 1; turn <= 5; turn++) { document.type(VUE.replace('const', `/* ${'x'.repeat(turn)} */ const`)); assert.equal(await target(), `count at ${28 + turn}`); } document.type(VUE.replace('{{ count', '{{ other')); assert.equal(await target(), undefined); assert.deepEqual(project.log(), []); assert.equal(opened.mock.callCount(), manifests, 'the manifests are read once');
  document.type(VUE); fs.writeFileSync(editor.at('node_modules/typescript/package.json'), '{"name":"typescript","version":"1.0.1","main":"lib/typescript.js"}'); assert.equal(await target(), 'count at 21'); assert.deepEqual(project.log(), ['compiler', 'load']); assert.equal(opened.mock.callCount(), manifests + 1);
  editor.fire('folders', {}); assert.equal(await target(), 'count at 21'); assert.deepEqual(project.log(), ['compiler', 'load']);
});
