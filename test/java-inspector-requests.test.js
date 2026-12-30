'use strict';

// What is written to the inspector process of the editor (LiveInspector in src/inspections/java-inspector.js). The process is a stand-in that
// keeps what it is told and answers each request with nothing found.

const assert = require('node:assert/strict');
const children = require('node:child_process');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const requests = [], agents = []; let starts = 0, ends = 0;
children.execFile = (_file, args, _options, done) => { fs.writeFileSync(path.join(args[args.indexOf('-d') + 1], 'Inspector.class'), ''); setImmediate(done, null, '', ''); };
children.spawn = (_file, args) => {
  starts++; agents.push(args.filter(arg => arg.startsWith('-javaagent:'))); const child = new EventEmitter(), stream = () => Object.assign(new EventEmitter(), { setEncoding() { return this; } }); Object.assign(child, { stdout: stream(), stderr: stream(), stdin: Object.assign(new EventEmitter(), { write(text) { requests.push(text); const number = /^offer\t(\d+)/u.exec(text)?.[1]; setImmediate(() => child.stdout.emit('data', number ? `offers\t${number}\noffered\n` : 'part\nend\n')); } }), kill() { ends++; } }); return child;
};
const { LiveInspector } = require('../src/inspections/java-inspector');
const { lombokJar, sha256, temporary, write } = require('./helpers/lombok-fixture');

function inspector(t, { lombok, ...more } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-asked-')), engine = { javaHome: path.join(root, 'jdk'), serverPath: path.join(root, 'server'), ...lombok && { lombok } }; fs.mkdirSync(engine.javaHome); fs.mkdirSync(path.join(engine.serverPath, 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(engine.javaHome, 'release'), 'JAVA_VERSION="25"\n'); fs.writeFileSync(path.join(engine.serverPath, 'plugins', 'org.eclipse.jdt.core_1.jar'), ''); requests.length = 0; const live = new LiveInspector({ engine, storage: path.join(root, 'made'), ...more }); t.after(() => { live.dispose(); fs.rmSync(root, { recursive: true, force: true }); }); return live;
}
const at = name => path.resolve('/work/shop', name), moduleOf = name => ({ level: 21, sources: [at(`${name}/src`)], classpath: [at(`lib/${name}.jar`)], roots: [at(`${name}/src`)] }), lines = (text, what) => text.split('\n').filter(line => line.startsWith(`${what}\t`)).map(line => line.slice(what.length + 1));

test('the modules stand in the same order whatever file is asked about, with the file in its own', async t => {
  const live = inspector(t), one = moduleOf('one'), two = moduleOf('two'), texts = [at('a.xml'), at('b.xml')], ask = (modules, name) => live.inspect({ path: at(`${name}/src/A.java`), text: 'class A {\n}', checks: ['unused'], modules, texts });
  await ask([one, two], 'one'); await ask([two, one], 'two'); const [first, second] = requests; assert.deepEqual(lines(first, 'root'), lines(second, 'root')); assert.equal(lines(first, 'root').length, 2); assert.deepEqual(lines(first, 'text').map(file => path.basename(file)), ['a.xml', 'b.xml']); assert.deepEqual(lines(second, 'text'), lines(first, 'text'));
  for (const [text, name] of [[first, 'one'], [second, 'two']]) { const blocks = text.split(/^module$/mu).slice(1), own = blocks.filter(block => lines(block, 'file').length); assert.equal(own.length, 1); assert.match(lines(own[0], 'root')[0], RegExp(`${name}.src$`, 'u')); assert.deepEqual(lines(own[0], 'unsaved'), ['0\tclass A {\\n}']); }
});

test('what can be done at a place is asked with the module of the file alone', async t => {
  const live = inspector(t), one = moduleOf('one'), others = Array.from({ length: 30 }, (_, number) => moduleOf(`other${number}`)), source = { path: at('one/src/A.java'), text: 'class A {}', modules: [one, ...others] }; await live.offers(source, 3); await live.types(source, 3);
  assert.equal(requests.length, 2); for (const text of requests) { assert.equal(text.split(/^module$/mu).length, 2); assert.deepEqual(lines(text, 'classpath').map(file => path.basename(file)), ['one.jar']); assert.equal(lines(text, 'unsaved').length, 1); }
});

test('the settings of the modules and the list of files are written down once, not at every key', async t => {
  const live = inspector(t); let reads = 0; const watched = item => new Proxy(item, { get(target, name) { if (name === 'classpath') reads++; return target[name]; } }), modules = Array.from({ length: 20 }, (_, number) => watched(moduleOf(`m${number}`))), texts = Array.from({ length: 50 }, (_, number) => at(`${number}.xml`)); let passes = 0; texts.map = (...run) => { passes++; return Array.prototype.map.apply(texts, run); };
  for (let key = 0; key < 10; key++) { const text = `class A { int a${key}; }`; await live.inspect({ path: at('m0/src/A.java'), text, checks: [], modules, texts }); assert.deepEqual(lines(requests.at(-1), 'unsaved'), [`0\t${text}`]); assert.equal(lines(requests.at(-1), 'classpath').length, 20); assert.equal(lines(requests.at(-1), 'text').length, 50); }
  assert.ok(reads <= 40, `${reads} class paths read for 20 modules`); assert.equal(passes, 1); assert.equal(starts, 3, 'one process for each inspector');
  // Another project or another list is another request.
  await live.inspect({ path: at('m0/src/A.java'), text: '', checks: [], modules: [{ ...moduleOf('m0'), classpath: [at('lib/new.jar')] }], texts: [at('new.xml')] }); assert.deepEqual([lines(requests.at(-1), 'classpath'), lines(requests.at(-1), 'text')].map(list => list.map(file => path.basename(file))), [['new.jar'], ['new.xml']]);
});

test('the process stays while the bulb asks about the caret, and ends when nobody asks', async t => {
  const live = inspector(t, { rest: 400 }), source = { path: at('one/src/A.java'), text: 'class A {}', modules: [moduleOf('one')] }, pause = time => new Promise(resolve => setTimeout(resolve, time));
  await live.inspect({ ...source, checks: [] }); const before = [starts, ends];
  for (let stop = 0; stop < 8; stop++) { await pause(100); await live.offers(source, 5); }
  assert.deepEqual([starts, ends], before, 'the caret has moved for twice that time');
  await pause(700); assert.deepEqual([starts, ends], [before[0], before[1] + 1]);
});

test('a project that uses Lombok is inspected with the Lombok of the Java engine, whatever version it has itself', async t => {
  const root = temporary(t), own = lombokJar('1.18.90'), sum = sha256(own), copies = path.join(root, 'home'), bundled = { path: path.join(root, 'engine', 'lombok-1.18.90.jar'), version: '1.18.90', sha256: sum };
  write(root, { 'engine/lombok-1.18.90.jar': own, 'a/lombok-1.18.28.jar': 'old', 'b/lombok-1.18.36.jar': 'another', 'named/mine.jar': lombokJar('1.18.80') }); agents.length = 0;
  const using = name => ({ ...moduleOf('one'), classpath: [path.join(root, name)] }), ask = (live, module) => live.inspect({ path: at('one/src/A.java'), text: 'class A {}', checks: [], modules: [module] }), jar = ([argument]) => /^-javaagent:(.+)=ECJ$/u.exec(argument)[1];
  const live = inspector(t, { lombok: { override: undefined, bundled, places: [copies] } }); await ask(live, using('a/lombok-1.18.28.jar')); await ask(live, using('b/lombok-1.18.36.jar'));
  assert.equal(agents.length, 1, 'one process for both projects'); assert.deepEqual([path.dirname(jar(agents[0])), sha256(fs.readFileSync(jar(agents[0])))], [fs.realpathSync.native(copies), sum], 'a copy, so that an update can replace the one of the app');
  // A project without Lombok gets a process without it.
  await ask(live, moduleOf('one')); assert.deepEqual(agents[1], []);
  // The jar of the settings goes first.
  await ask(inspector(t, { lombok: { override: path.join(root, 'named', 'mine.jar'), bundled, places: [copies] } }), using('a/lombok-1.18.28.jar')); assert.match(jar(agents[2]), /lombok-agent-1\.18\.80-/u);
  // An engine without Lombok leaves the one of the project, one process for each.
  const plain = inspector(t); await ask(plain, using('a/lombok-1.18.28.jar')); await ask(plain, using('b/lombok-1.18.36.jar')); assert.deepEqual(agents.slice(3).map(jar).map(file => path.basename(file)), ['lombok-1.18.28.jar', 'lombok-1.18.36.jar']);
});
