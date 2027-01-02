'use strict';

// Step Into with simple getters, class loaders and several calls in a line (src/java/debug-step-into.js, debug-step.js,
// docs/desktop-05960-debugger-settings.md), without a program. The engine itself answers in debug-step-into-engine.test.js.

const assert = require('node:assert/strict');
const test = require('node:test');
const { StepInto, isClassLoader, isSimpleGetter } = require('../src/java/debug-step-into');
const { createSmartStep } = require('../src/java/debug-step');

const SHELF = `package demo;
@Data
class Shelf {
    private String name;
    String getName() { return name; }
    String title() {
        return this.name; // the same
    }
    String loud() {
        return name.toUpperCase();
    }
    int size() { int all = 3; return all + 1; }
    static int count() {
        return Shelf.total;
    }
    String near(int by) { return name; }
}
record Box(String label, int... sizes) { }
class Own extends java.net.URLClassLoader {
    public Class<?> loadClass(String name) throws ClassNotFoundException {
        return super.loadClass(name);
    }
    int other() {
        return 3;
    }
}`, at = text => SHELF.split('\n').findIndex(line => line.includes(text)) + 1;

test('a simple getter gives a field and nothing else', () => {
  const simple = (line, name) => isSimpleGetter(SHELF, at(line), name);
  assert.deepEqual([simple('getName()', 'Shelf.getName()'), simple('the same', 'Shelf.title()'), simple('Shelf.total', 'Shelf.count()'), simple('@Data', 'Shelf.getName()'), simple('record Box', 'Box.label()'), simple('record Box', 'Box.sizes()')], [true, true, true, true, true, true]);
  assert.deepEqual([simple('toUpperCase', 'Shelf.loud()'), simple('int size', 'Shelf.size()'), simple('int by', 'Shelf.near(int)'), simple('@Data', 'Shelf.toString()'), simple('record Box', 'Box.hashCode()'), isSimpleGetter(SHELF, 500, 'Shelf.getName()')], [false, false, false, false, false, false]);
  assert.deepEqual([isClassLoader(SHELF, 'Own.loadClass(String)'), isClassLoader(SHELF, 'Own.other()'), isClassLoader(SHELF, 'Shelf.loadClass(String)')], [true, false, false]);
});

test('a step goes past the methods that are not wanted, and the client sees one step', async () => {
  const asked = [], given = []; let wants = { getters: true, loaders: true }, into; const turn = () => new Promise(resolve => setImmediate(resolve));
  const answer = (body, success = true) => { const { seq, command } = asked.at(-1); assert.equal(into.take({ type: 'response', request_seq: seq, command, success, body }), true); }, stand = (name, text, totalFrames) => ({ totalFrames, stackFrames: [{ id: 1, name, line: at(text), source: { path: '/demo/Shelf.java' } }] });
  const stop = (reason = 'step', threadId = 1) => into.take({ type: 'event', event: 'stopped', body: { reason, threadId } }), start = (args = { threadId: 1 }, command = 'stepIn') => { asked.length = given.length = 0; into = new StepInto({ write: message => asked.push(message), deliver: message => given.push(message), stops: () => 7, wants: () => wants, read: async () => SHELF }); into.request({ seq: 5, command, arguments: args }); };
  const begin = () => { start(); answer(stand('Main.main(String[])', 'class Shelf', 1)); };
  begin(); assert.equal(stop(), true); answer(stand('Shelf.getName()', 'getName()', 2)); await turn(); assert.deepEqual([asked.at(-1).command, asked.at(-1).arguments], ['stepOut', { threadId: 1, rocketbrainStops: 7 }]); answer();
  // Back in the line it goes on with its next call, which is meant.
  assert.equal(into.take({ type: 'event', event: 'continued' }), true); assert.equal(stop(), true); assert.equal(asked.at(-1).command, 'stepIn'); answer(); assert.equal(stop(), true); answer(stand('Shelf.loud()', 'toUpperCase', 2)); await turn();
  assert.deepEqual([given.map(message => message.event), into.active], [['stopped'], undefined]); assert.equal(stop(), false, 'the next stop is none of its own');
  // The next line of a method looks like a getter, and a class loader that was there before the step was not entered.
  for (const [name, text] of [['Shelf.title()', 'the same'], ['Own.loadClass(String)', 'super.loadClass']]) { begin(); stop(); answer(stand(name, text, 1)); await turn(); assert.deepEqual([given.length, asked.at(-1).command], [1, 'stackTrace'], name); }
  begin(); stop(); answer(stand('Own.loadClass(String)', 'super.loadClass', 2)); await turn(); assert.equal(asked.at(-1).command, 'stepOut');
  // A breakpoint in a getter counts, and so do an exception, another thread and Pause.
  for (const [reason, thread] of [['breakpoint', 1], ['exception', 1], ['step', 2]]) { begin(); assert.deepEqual([stop(reason, thread), into.active], [false, undefined], reason); }
  begin(); stop(); into.pause(); answer(stand('Shelf.getName()', 'getName()', 2)); await turn(); assert.equal(given.length, 1);
  begin(); assert.deepEqual([into.take({ type: 'event', event: 'terminated' }), into.active], [false, undefined]);
  // What cannot be read or left is shown.
  begin(); stop(); answer(undefined, false); assert.equal(given.length, 1); begin(); stop(); answer(stand('Shelf.getName()', 'getName()', 2)); await turn(); answer(undefined, false); assert.equal(given.length, 1);
  // A chosen call is meant, and other steps are none of its business.
  start({ threadId: 1, targetId: 4 }); assert.deepEqual([asked, into.active], [[], undefined]); start({ threadId: 1 }, 'next'); assert.deepEqual(asked, []);
  wants = { getters: false, loaders: true }; begin(); stop(); answer(stand('Shelf.getName()', 'getName()', 2)); await turn(); assert.equal(given.length, 1); wants = { getters: false, loaders: false }; start(); assert.deepEqual(asked, []);
});

const LINE = [{ id: 1, label: 'join(shelf.getName(), text(total(base)))', line: 8, column: 5, endLine: 8, endColumn: 45 }, { id: 2, label: 'shelf.getName()', line: 8, column: 10, endLine: 8, endColumn: 25 }, { id: 3, label: 'text(total(base))', line: 8, column: 27, endLine: 8, endColumn: 44 }, { id: 4, label: 'total(base)', line: 8, column: 32, endLine: 8, endColumn: 43 }];
function stepper({ targets = LINE, desktop = true, answers = [] } = {}) {
  const state = { state: 'stopped', stopVersion: 1, threadId: 9, capabilities: { supportsStepInTargetsRequest: true } }, steps = [], shown = [], lists = [], stand = { line: 8, name: 'Main.main(String[])', totalFrames: 1 };
  const session = { type: 'rocketbrain-java', id: 'mine', async customRequest(method, args) { if (method === 'stackTrace') return { totalFrames: stand.totalFrames, stackFrames: [{ id: 15, name: stand.name, line: stand.line, source: { path: 'C:\\shop\\Main.java' } }] }; if (method === 'stepInTargets') return { targets }; steps.push(args); } };
  const vscode = { debug: { activeDebugSession: session }, Uri: { file: name => ({ toString: () => 'file:///' + name.replaceAll('\\', '/') }) }, window: { async showQuickPick(rows) { lists.push(rows.map(row => row.label)); return rows.at(-1); } }, commands: { async executeCommand(command, asked) { shown.push([command, asked.uri, asked.targets.map(target => target.id)]); return answers.shift(); } } };
  const service = createSmartStep(vscode, { getState: () => state, ensureTrusted() {}, desktop });
  const stop = (reason, { threadId = 9, ...more } = {}) => { Object.assign(stand, more); service.watch(session, { type: 'event', event: 'stopped', body: { reason, threadId } }); service.watch(session, { type: 'response', command: 'stackTrace', success: true, body: { totalFrames: stand.totalFrames, stackFrames: [{ line: stand.line, name: stand.name }] } }); };
  return { service, steps, shown, lists, stop };
}

test('a line with several calls asks in the editor which one is meant, and leaves the usual step to other lines', async () => {
  const { service, steps, shown, lists } = stepper({ answers: [{ id: 4 }, {}] });
  assert.equal(await service.into(), true); assert.deepEqual([shown, steps, lists], [[['rocketbrain.desktop.debug.stepTargets', 'file:///C:/shop/Main.java', [1, 2, 3, 4]]], [{ threadId: 9, targetId: 4 }], []]);
  // Escape leaves everything as it is, and is no reason for another step.
  assert.equal(await stepper({ answers: [{}] }).service.into(), true);
  const single = stepper({ targets: LINE.slice(3) }); assert.deepEqual([await single.service.into(), single.shown, single.steps], [false, [], []]);
  // Smart Step Into needs no question for a single call. Without an editor for the file the list appears.
  await single.service.choose(); assert.deepEqual([single.shown, single.steps], [[], [{ threadId: 9, targetId: 4 }]]);
  const far = stepper({ answers: [undefined] }); await far.service.into(); assert.deepEqual([far.lists.length, far.steps], [1, [{ threadId: 9, targetId: 4 }]]);
  const plain = stepper({ targets: LINE.map(({ id, label }) => ({ id, label })) }); await plain.service.into(); assert.deepEqual([plain.shown, plain.lists.length], [[], 1]); const web = stepper({ desktop: false }); await web.service.into(); assert.deepEqual([web.shown, web.lists.length], [[], 1]);
});

test('back from a call only those after it are offered, until the program leaves the line', async () => {
  const run = async (...stops) => { const own = stepper({ answers: [{ id: 2 }, { id: 4 }, {}] }); await own.service.into(); for (const [reason, more] of stops) own.stop(reason, more); await own.service.into(); return own; }, inside = ['step', { totalFrames: 2, line: 30, name: 'Shelf.getName()' }], back = ['step', { totalFrames: 1, line: 8, name: 'Main.main(String[])' }];
  const own = await run(inside, back); assert.deepEqual(own.shown.at(-1)[2], [1, 3, 4]);
  own.stop(...inside); own.stop(...back); await own.service.into(); assert.deepEqual(own.shown.at(-1)[2], [1, 3], 'the calls within the last one are over too');
  // The line has all its calls again in the next round, after a breakpoint and in another call of the method.
  assert.deepEqual((await run(inside, back, ['step', { line: 9 }], ['step', { line: 8 }])).shown.at(-1)[2], [1, 2, 3, 4]); assert.deepEqual((await run(inside, ['breakpoint', back[1]])).shown.at(-1)[2], [1, 2, 3, 4]);
  assert.deepEqual((await run(inside, ['step', { totalFrames: 1, line: 8, name: 'Main.other()' }])).shown.at(-1)[2], [1, 2, 3, 4]); assert.deepEqual((await run(inside, ['breakpoint', { threadId: 4 }], back)).shown.at(-1)[2], [1, 3, 4], 'another thread does not matter');
});
