'use strict';

// The builds behind the Build tool window (src/java/build-window.js).

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { buildBefore, consoleProblems, registerBuilds, stateOf } = require('../src/java/build-window');

const root = path.resolve('D:/shop'), at = name => path.join(root, name);
function rig(t, settings = {}, folder = root, more = {}) {
  const told = [], commands = new Map(), watched = {}, problems = [], noted = [];
  const uri = file => ({ scheme: 'file', fsPath: file, toString: () => pathToFileURL(file).href });
  const vscode = {
    CancellationTokenSource: class { constructor() { const heard = new Set(); this.token = { isCancellationRequested: false, onCancellationRequested: run => { heard.add(run); return { dispose: () => heard.delete(run) }; } }; this.heard = heard; } cancel() { this.token.isCancellationRequested = true; for (const run of [...this.heard]) run(); } dispose() {} },
    DiagnosticSeverity: { Error: 0, Warning: 1 }, Uri: { file: uri },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async (id, event) => { if (id === 'rocketbrain.desktop.buildWindow') told.push(structuredClone(event)); } },
    window: { registerTreeDataProvider: () => ({ dispose() {} }) }, languages: { getDiagnostics: () => problems, onDidChangeDiagnostics: () => ({ dispose() {} }) },
    workspace: { name: 'shop', workspaceFolders: [{ uri: uri(folder) }], saveAll: async () => { noted.push('saved'); }, getConfiguration: () => ({ get: (key, fallback) => settings[key] ?? fallback }),
      createFileSystemWatcher: () => ({ onDidChange: run => { watched.change = run; return { dispose() {} }; }, onDidCreate: () => ({ dispose() {} }), onDidDelete: () => ({ dispose() {} }), dispose() {} }) }
  };
  const builds = registerBuilds(vscode, { quiet: 1, longest: 20, ...more }); t.after(() => builds.dispose());
  const problem = (file, line, severity, message, code, source = 'Java') => problems.push([uri(at(file)), [{ source, severity, message, code, range: { start: { line: line - 1, character: 2 } } }]]);
  return { builds, told, commands, problems, problem, noted, touch: file => watched.change(uri(path.join(folder, file))), end: () => told.at(-1) };
}

test('a build is told from its start to its end, and nothing new is up to date', async t => {
  const r = rig(t), work = async ({ line }) => { line('Compiling'); return 'succeeded'; };
  await r.builds.run({ whole: true, work });
  assert.deepEqual(r.told.map(event => event.type), ['start', 'write', 'end']); assert.equal(r.told[0].title, 'shop'); assert.equal(r.told[0].kind, 'build'); assert.deepEqual(r.noted, ['saved']);
  assert.deepEqual([r.end().state, r.end().upToDate, r.end().showError, r.end().notify], ['succeeded', false, true, true]);
  await r.builds.run({ whole: true, work }); assert.equal(r.end().upToDate, true);
  // The build's own output changes nothing, a source does.
  r.touch('target/classes/a.xml'); await r.builds.run({ whole: true, work }); assert.equal(r.end().upToDate, true);
  r.touch('src/A.java'); await r.builds.run({ whole: true, work }); assert.equal(r.end().upToDate, false);
  await r.builds.run({ whole: true, kind: 'rebuild', work }); assert.equal(r.end().upToDate, false);
  // The project itself may stand in a folder with the name of an output.
  const inner = rig(t, {}, path.resolve('D:/build/shop')); await inner.builds.run({ whole: true, work }); inner.touch('build/classes/a.xml'); await inner.builds.run({ whole: true, work }); assert.equal(inner.end().upToDate, true); inner.touch('src/A.java'); await inner.builds.run({ whole: true, work }); assert.equal(inner.end().upToDate, false);
});

test('the problems of the compiler, by file and line, with the warnings a compiler gives of its own accord', async t => {
  const r = rig(t, { showFirstError: false });
  r.problem('src/b/B.java', 9, 0, 'cannot be resolved'); r.problem('src/a/A.java', 12, 1, 'stop() has been deprecated and marked for removal', 0x04000000 + 1401);
  r.problem('src/a/A.java', 3, 0, 'Type mismatch', { value: '16777233' }); r.problem('src/a/A.java', 4, 1, 'The value of x is not used', '536870973'); r.problem('src/a/A.java', 5, 0, 'A style rule', 'x', 'Rocketbrain');
  const { state } = await r.builds.run({ work: async () => 'errors' }); assert.equal(state, 'errors');
  assert.deepEqual(r.end().files.map(file => [file.folder.replaceAll('\\', '/'), file.name, file.problems.map(item => [item.severity, item.line])]), [['src/a', 'A.java', [['error', 3], ['warning', 12]]], ['src/b', 'B.java', [['error', 9]]]]);
  assert.equal(r.end().showError, false);
  await r.builds.run({ inside: file => file.includes(`${path.sep}b${path.sep}`), work: async () => 'errors' }); assert.deepEqual(r.end().files.map(file => file.name), ['B.java']);
});

test('the warnings are those that the settings ask for, one may end the build, and errors without a place are told of', async t => {
  const r = rig(t, {}, root, { judge: () => ({ tells: (number, file) => number === 572 && file.includes('a'), isStrict: file => file.endsWith('A.java') }) }), lines = () => r.told.filter(event => event.type === 'write').flatMap(event => event.lines.map(line => line.text));
  r.problem('src/a/A.java', 12, 1, 'List is a raw type', 572); r.problem('src/a/A.java', 14, 1, 'stop() has been deprecated and marked for removal', 1401);
  assert.equal((await r.builds.run({ work: async () => 'succeeded' })).state, 'errors'); assert.deepEqual(r.end().files[0].problems.map(item => [item.severity, item.line, item.text]), [['error', 1, 'The parameter -Werror makes warnings end the build'], ['warning', 12, 'List is a raw type']]); assert.deepEqual(lines(), []);
  const other = rig(t); await other.builds.run({ work: async () => 'errors' }); assert.match(other.told.find(event => event.type === 'write').lines[0].text, /errors that the editor does not show/u);
});

test('one build at a time, which can be stopped and run again', async t => {
  const r = rig(t), runs = []; let release;
  const running = r.builds.run({ kind: 'rebuild', work: ({ token }) => { runs.push(1); return new Promise(resolve => { release = () => resolve(token.isCancellationRequested ? 'cancelled' : 'succeeded'); }); } });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(r.builds.running, true);
  await assert.rejects(r.builds.run({ work: async () => 'succeeded' }), /already running/u);
  assert.equal(r.commands.get('rocketbrain.java.build.stop')(), true); release(); assert.equal((await running).state, 'cancelled'); assert.equal(r.builds.stop(), false);
  const again = r.commands.get('rocketbrain.java.build.rerun')(); await new Promise(resolve => setImmediate(resolve)); release(); assert.equal((await again).state, 'succeeded');
  assert.equal(runs.length, 2); assert.deepEqual(r.told.filter(event => event.type === 'start').map(event => event.kind), ['rebuild', 'rebuild']);
  // The build before a run is not the one that is run again.
  let now = 0, most = 0; const compile = async () => { most = Math.max(most, ++now); await new Promise(resolve => setImmediate(resolve)); now--; return 1; };
  assert.deepEqual([await Promise.all([1, 2, 3].map(() => buildBefore(r.builds, compile))), most], [[true, true, true], 1], 'programs that start together are built one after the other');
  assert.equal(await buildBefore(r.builds, async () => 1), true); assert.equal(await buildBefore(r.builds, async () => 2), false);
  const last = r.builds.rerun(); await new Promise(resolve => setImmediate(resolve)); release(); await last; assert.equal(runs.length, 3);
});

test('what Gradle writes is shown line by line, and the problems of javac and Kotlin are read from it', async t => {
  const r = rig(t);
  const text = [`${at('src/A.java')}:7: error: incompatible types: String cannot be converted to int`, '        int count = name;', '                    ^', `${at('src/A.java')}:8: error: cannot find symbol`, '        return missing;', '               ^', '  symbol:   variable missing', '  location: class A',
    `${at('src/A.java')}:3: warning: [removal] stop() in Thread has been deprecated and marked for removal`, '    new Thread().stop();', '                ^', '3 problems', `e: ${pathToFileURL(at('src/B.kt')).href}:4:9 Unresolved reference 'x'.`, '> Task :compileJava FAILED', ''].join('\r\n');
  const { state } = await r.builds.run({ engine: false, console: true, work: async ({ write }) => { write(text.slice(0, 50)); write(text.slice(50)); return 'errors'; } });
  assert.equal(state, 'errors'); assert.equal(r.told.filter(event => event.type === 'write').flatMap(event => event.lines).length, 14);
  assert.deepEqual(r.end().files.map(file => [file.name, file.problems]), [['A.java', [{ line: 3, column: 17, severity: 'warning', text: '[removal] stop() in Thread has been deprecated and marked for removal' },
    { line: 7, column: 21, severity: 'error', text: 'incompatible types: String cannot be converted to int' }, { line: 8, column: 16, severity: 'error', text: 'cannot find symbol\n  symbol:   variable missing\n  location: class A' }]],
    ['B.kt', [{ line: 4, column: 9, severity: 'error', text: 'Unresolved reference \'x\'.' }]]]);
  assert.deepEqual(consoleProblems('BUILD SUCCESSFUL in 2s\n2 actionable tasks: 2 executed\n'), []);
});

test('a build that could not run says why', async t => {
  const r = rig(t), answer = await r.builds.run({ work: async () => { throw Error('The engine is not ready.'); } });
  assert.deepEqual([answer.state, answer.failure, r.end().failure, r.end().state], ['failed', 'The engine is not ready.', 'The engine is not ready.', 'failed']); assert.equal(r.builds.running, false);
});

test('a build that the engine could not finish says which module it was, with the way to the log', async t => {
  let module = 'sea was not compiled. The Java output has the reason.'; const shown = [], r = rig(t, {}, root, { reason: () => module, output: { appendLine() {}, show: () => shown.push('log') } });
  // Before a run as well: until now the window was red and empty there.
  for (const answer of [0, 'FAILED', undefined]) { assert.equal(await buildBefore(r.builds, async () => answer), false); assert.deepEqual([r.end().state, r.end().failure, r.end().log], ['failed', module, true]); }
  module = undefined; await buildBefore(r.builds, async () => 0); assert.equal(r.end().failure, 'The Java engine could not finish the build. Its message is in the Java output.');
  assert.equal(await buildBefore(r.builds, async () => 3), false); assert.match(r.end().failure, /does not know this module yet/u); assert.equal(r.end().log, undefined);
  r.commands.get('rocketbrain.java.build.log')(); assert.deepEqual(shown, ['log']);
  const token = { isCancellationRequested: false }; assert.deepEqual([stateOf(1, token), stateOf('SUCCEED', token), stateOf(2, token), stateOf('WITH_ERROR', token), stateOf(0, { isCancellationRequested: true })], ['succeeded', 'succeeded', 'errors', 'errors', 'cancelled']);
});

test('Stop frees the window during the build before a run, also when the engine never answers', async t => {
  const r = rig(t); let given; const run = buildBefore(r.builds, token => { given = token; return new Promise(() => {}); }); while (!given) await new Promise(resolve => setImmediate(resolve));
  assert.equal(given.isCancellationRequested, false); assert.equal(r.commands.get('rocketbrain.java.build.stop')(), true); assert.equal(await run, false); assert.deepEqual([r.end().state, r.end().failure, r.builds.running, given.isCancellationRequested], ['cancelled', undefined, false, true]);
  // The answer that comes later as an error is nobody's any more.
  let fail; const late = buildBefore(r.builds, () => new Promise((_resolve, reject) => { fail = reject; })); while (!fail) await new Promise(resolve => setImmediate(resolve)); r.builds.stop(); assert.equal(await late, false); fail(Error('cancelled')); await new Promise(resolve => setImmediate(resolve));
});

test('what is done for a build elsewhere stands in its text', async t => {
  const r = rig(t); r.builds.tell('nobody builds'); await r.builds.run({ work: async ({ line }) => { line('Compiling'); r.builds.tell('Compiling sea again without annotation processors'); return 'succeeded'; } }); r.builds.tell('it is over');
  assert.deepEqual(r.told.filter(event => event.type === 'write').flatMap(event => event.lines.map(line => line.text)), ['Compiling', 'Compiling sea again without annotation processors']);
});

const compiled = [
  '> Task :compileJava FAILED', at('src/main/java/shop/Main.java') + ':5: warning: [deprecation] size() in Old has been deprecated', '        String size = Old.size();', '                         ^',
  at('src/main/java/shop/Main.java') + ':5: error: incompatible types: int cannot be converted to String', '        String size = Old.size();', '                              ^', '1 error', '1 warning', '', '> Task :web:compileJava',
  at('web/src/main/java/shop/Page.java') + ':4: warning: [deprecation] size() in Old has been deprecated', '    int count = Old.size();', '                   ^', '1 warning', '',
  'FAILURE: Build completed with 2 failures.', '', '1: Task failed with an exception.', '-----------', '* What went wrong:', "Execution failed for task ':compileJava'.", '> Compilation failed; see the compiler output below.',
  '  ' + at('src/main/java/shop/Main.java') + ':5: error: incompatible types: int cannot be converted to String', '          String size = Old.size();', '                                ^', '', '* Try:', '> Check your code', '',
  '2: Task failed with an exception.', '-----------', '* Where:', "Build file '" + at('build.gradle') + "' line: 20", '', '* What went wrong:', "Execution failed for task ':breaks'.", '> The shelf is broken', '', '* Try:', '> Run with --scan', '', 'BUILD FAILED in 5s', ''].join('\n');

test('a build of Gradle tells its tasks as they end, and each problem below its own task', async t => {
  const r = rig(t), times = new Map([[':compileJava', 751], [':breaks', 18]]);
  const { state, files } = await r.builds.run({ engine: false, console: true, steps: true, work: async ({ write, gradle }) => {
    const own = gradle(); own.times = () => times;
    // The search for the tasks comes before.
    own.write('> Task :help\n'); own.start();
    for (const piece of [compiled.slice(0, 900), compiled.slice(900), '> Task :breaks FAILED\n']) { write(piece); own.write(piece); }
    return 'errors';
  } });
  assert.equal(state, 'errors'); assert.equal(r.told[0].steps, true);
  assert.deepEqual(r.told.filter(event => event.type === 'steps').flatMap(event => event.steps), [{ id: '0:compileJava', path: ':compileJava', state: 'failed' }, { id: '0:web:compileJava', path: ':web:compileJava', state: 'done' }, { id: '0:breaks', path: ':breaks', state: 'failed' }]);
  assert.deepEqual(r.end().steps, [{ id: '0:compileJava', path: ':compileJava', state: 'failed', time: 751 }, { id: '0:web:compileJava', path: ':web:compileJava', state: 'done' }, { id: '0:breaks', path: ':breaks', state: 'failed', time: 18 }]);
  // What Gradle 9 repeats below its reason is not told twice, and a reason with a place in a script is a problem there.
  assert.deepEqual(files.map(file => [file.step, file.name, file.folder.replaceAll('\\', '/'), file.problems.map(item => [item.severity, item.line, item.text.split('\n')[0]])]), [
    ['0:breaks', 'build.gradle', '', [['error', 20, 'The shelf is broken']]],
    ['0:compileJava', 'Main.java', 'src/main/java/shop', [['warning', 5, '[deprecation] size() in Old has been deprecated'], ['error', 5, 'incompatible types: int cannot be converted to String']]],
    ['0:web:compileJava', 'Page.java', 'web/src/main/java/shop', [['warning', 4, '[deprecation] size() in Old has been deprecated']]]]);
  // The text of a problem is that of the compiler, with the line of the source and the mark.
  assert.equal(files[1].problems[1].details, [at('src/main/java/shop/Main.java') + ':5: error: incompatible types: int cannot be converted to String', '        String size = Old.size();', '                              ^'].join('\n')); assert.equal(files[1].problems[1].text, 'incompatible types: int cannot be converted to String'); assert.equal('reasons' in r.end(), false);
});

test('a reason without a place is told of its task, and the tasks of a second project do not mix with those of the first', async t => {
  const r = rig(t), failure = "FAILURE: Build failed with an exception.\n\n* What went wrong:\nExecution failed for task ':test'.\n> There were failing tests.\n\n* Try:\n> Run with --scan\n\nBUILD FAILED in 1s\n";
  const { state } = await r.builds.run({ engine: false, console: true, steps: true, work: async ({ gradle }) => { for (const text of ['> Task :test\n', '> Task :test FAILED\n\n' + failure]) { const own = gradle(); own.start(); own.write(text); } return 'errors'; } });
  assert.equal(state, 'errors'); assert.deepEqual(r.end().steps.map(step => [step.id, step.state]), [['0:test', 'done'], ['1:test', 'failed']]);
  assert.deepEqual(r.end().reasons, [{ text: 'There were failing tests.', details: "Execution failed for task ':test'.\n> There were failing tests.", step: '1:test' }]);
  // Errors of the compiler that could not be read are told as Gradle says them.
  const other = rig(t); await other.builds.run({ engine: false, console: true, steps: true, work: async ({ gradle }) => { const own = gradle(); own.start(); own.write("> Task :compileJava FAILED\nFAILURE: \n* What went wrong:\nExecution failed for task ':compileJava'.\n> Compilation failed; see the compiler error output for details.\n"); return 'errors'; } });
  assert.deepEqual(other.end().reasons.map(reason => [reason.step, reason.text]), [['0:compileJava', 'Compilation failed; see the compiler error output for details.']]);
  // A script that cannot be read has no tasks, but a reason with a place.
  const script = rig(t), heard = []; await script.builds.run({ engine: false, console: true, steps: true, work: async ({ gradle }) => { const own = gradle(); heard.push(own.hasReason()); own.write("> Task :help\nFAILURE: Build failed with an exception.\n\n* Where:\nBuild file '" + at('web/build.gradle') + "' line: 6\n\n* What went wrong:\nA problem occurred evaluating project ':web'.\n> Could not get unknown property 'nothing' for project ':web'.\n\n* Try:\n"); heard.push(own.hasReason()); return 'errors'; } });
  assert.deepEqual(heard, [false, true]); assert.deepEqual([script.end().steps, script.told.some(event => event.type === 'steps')], [[], false]); assert.deepEqual(script.end().files.map(file => [file.name, file.step, file.problems.map(item => [item.line, item.text])]), [['build.gradle', undefined, [[6, "Could not get unknown property 'nothing' for project ':web'."]]]]);
  // Beside the engine the window keeps to the files.
  const both = rig(t); await both.builds.run({ console: true, work: async ({ write, gradle }) => { const own = gradle(); own.start(); own.write(compiled); write(compiled); return 'errors'; } });
  assert.deepEqual([both.told.some(event => event.type === 'steps'), 'steps' in both.end(), 'steps' in both.told[0], both.end().files.map(file => [file.name, file.problems.length, 'step' in file])], [false, false, false, [['Main.java', 2, false], ['Page.java', 1, false]]]);
});

test('a warning that only a build tells is told by the build that compiles, and by none that has nothing to do', async t => {
  const r = rig(t, {}, root, { hidden: () => [[{ scheme: 'file', fsPath: at('A.java'), toString: () => 'file:a' }, [{ source: 'Java', severity: 1, code: '103', message: 'old', range: { start: { line: 2, character: 4 } } }]]] });
  const run = more => r.builds.run({ whole: true, work: async () => 'succeeded', ...more }), told = answer => answer.files.flatMap(one => one.problems.map(problem => [problem.severity, problem.text, problem.line]));
  assert.deepEqual(told(await run()), [['warning', 'old', 3]]); assert.deepEqual(told(await run()), []); assert.equal(r.end().upToDate, true);
  assert.deepEqual(told(await run({ work: async ({ isAnew }) => { isAnew(); return 'succeeded'; } })), [['warning', 'old', 3]]);
});
