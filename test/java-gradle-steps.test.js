'use strict';

// The tasks of a Gradle build as the Build tool window tells them (src/java/gradle-steps.js). The texts are those of Gradle 8.4 and 9.7.1.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { compilerOf, createGradleSteps, gradleTimes, joinStreams, timesScript } = require('../src/java/gradle-steps');
const { consoleProblems } = require('../src/java/build-window');

test('the two streams of Gradle become one text of whole lines, whichever is read first', async () => {
  const at = 'C:\\shop\\Main.java', read = (pieces, options) => { const told = [], both = joinStreams(text => told.push(text), options); for (const piece of pieces) both.write(...piece); return { both, told, text: () => told.join('') }; };
  const errors = `${at}:5: error: incompatible types: int cannot be converted to String\n        String size = Old.size();\n                              ^\n1 error\n`, task = '\n> Task :compileJava FAILED\n', end = errors.indexOf(';') + 1;
  // As it happened: the end of the line came after the task.
  const own = read([['> Task :classes UP-TO-DATE\n', 0], [errors.slice(0, end), 1], [task, 0], [errors.slice(end), 1]]); own.both.end();
  assert.equal(own.text(), '> Task :classes UP-TO-DATE\n' + errors + task);
  // Wherever the text is cut the task is there, and so is the error with its source and the mark.
  for (let cut = 0; cut <= errors.length; cut++) {
    const { both, text } = read([[errors.slice(0, cut), 1], [task.slice(0, 9), 0], [task.slice(9), 0], [errors.slice(cut), 1], ['BUILD', 0]]); both.end();
    const reader = createGradleSteps(); reader.write(text()); assert.deepEqual(reader.end().steps, [{ path: ':compileJava', state: 'failed' }], String(cut)); assert.match(text(), /\nBUILD\n$/u);
    assert.deepEqual(consoleProblems(text()).map(problem => [problem.line, problem.text, problem.whole.split('\n').length]), [[5, 'incompatible types: int cannot be converted to String', 3]], String(cut));
  }
  // A line that does not end holds the other stream for a moment only.
  const slow = read([['Waiting', 1], ['> Task :one\n', 0], ['> Task :two\n', 0]], { wait: 20 }); assert.equal(slow.text(), ''); await new Promise(done => setTimeout(done, 80)); assert.equal(slow.text(), '> Task :one\n> Task :two\n'); slow.both.end(); assert.match(slow.text(), /Waiting\n$/u);
});
const { buildSpec } = require('../src/java/workbench-tasks');
const F = require('./java-workbench-fixture');

const read = (text, size = text.length) => { const told = [], reader = createGradleSteps(step => told.push(`${step.path} ${step.state}`)); for (let at = 0; at < text.length; at += size) reader.write(text.slice(at, at + size)); return { told, ...reader.end() }; };
const paths = steps => steps.map(step => `${step.path} ${step.state}`);

const PASSED = `To honour the JVM settings for this build a single-use Daemon process will be forked.
Daemon will be stopped at the end of the build
Reusing configuration cache.
> Task :compileJava
> Task :processResources UP-TO-DATE
> Task :classes
> Task :web:processResources NO-SOURCE
> Task :web:compileJava FROM-CACHE

> Task :sayHello
Hello from the task

> Task :slow SKIPPED

BUILD SUCCESSFUL in 5s
4 actionable tasks: 4 up-to-date
`;
const COMPILER = `
> Task :compileJava FAILED

[Incubating] Problems report is available at: file:///D:/shop/build/reports/problems/problems-report.html
1 actionable task: 1 executed
D:\\shop\\src\\main\\java\\shop\\Main.java:5: warning: [deprecation] size() in Old has been deprecated
        String size = Old.size();
                         ^
D:\\shop\\src\\main\\java\\shop\\Main.java:5: error: incompatible types: int cannot be converted to String
        String size = Old.size();
                              ^
1 error
1 warning

FAILURE: Build failed with an exception.

* What went wrong:
Execution failed for task ':compileJava' (registered by plugin class 'org.gradle.api.plugins.JavaBasePlugin').
> Compilation failed; see the compiler output below.
  D:\\shop\\src\\main\\java\\shop\\Main.java:5: warning: [deprecation] size() in Old has been deprecated
          String size = Old.size();
                           ^
  D:\\shop\\src\\main\\java\\shop\\Main.java:5: error: incompatible types: int cannot be converted to String
          String size = Old.size();
                                ^
  1 error
  1 warning

* Try:
> Check your code and dependencies to fix the compilation error(s)

BUILD FAILED in 5s
`;

test('the tasks come in the order of the build with what became of them, however the text is cut', () => {
  const wanted = [':compileJava done', ':processResources upToDate', ':classes done', ':web:processResources noSource', ':web:compileJava fromCache', ':sayHello done', ':slow skipped'];
  for (const size of [PASSED.length, 1, 37]) { const { steps, told, failures } = read(PASSED, size); assert.deepEqual(paths(steps), wanted); assert.deepEqual(told, wanted); assert.deepEqual(failures, []); }
  assert.deepEqual(paths(read(PASSED.replaceAll('\n', '\r\n'), 41).steps), wanted);
});

test('a task that is told twice stays one, and has the later word', () => {
  // Gradle writes the head again when other tasks have written in between.
  const { steps, told } = read('> Task :test\none\n> Task :web:test\ntwo\n> Task :test\nthree\n> Task :test FAILED\n');
  assert.deepEqual(paths(steps), [':test failed', ':web:test done']);
  assert.deepEqual(told, [':test done', ':web:test done', ':test failed']);
  assert.deepEqual(paths(read('> Task :test FAILED\n\n> Task :test\nmore\n').steps), [':test failed']);
  // What a program says is no head.
  assert.deepEqual(read(' > Task :no\nsaid > Task :no\n> Task no\n> Configure project :web\n').steps, []);
});

test('a build that failed says why, and where', () => {
  const own = `> Task :breaks FAILED\n\nFAILURE: Build failed with an exception.\n\n* Where:\nBuild file 'D:\\shop\\build.gradle' line: 20\n\n* What went wrong:\nExecution failed for task ':breaks' (registered in build file 'build.gradle').\n> The shelf is broken\n\n* Try:\n> Run with --stacktrace option to get the stack trace.\n\nBUILD FAILED in 5s\n`;
  assert.deepEqual(read(own).failures, [{ text: 'The shelf is broken', details: "Execution failed for task ':breaks' (registered in build file 'build.gradle').\n> The shelf is broken", path: 'D:\\shop\\build.gradle', line: 20, task: ':breaks' }]);
  const [script] = read(own.replace("Execution failed for task ':breaks' (registered in build file 'build.gradle').\n> The shelf is broken", "A problem occurred evaluating root project 'shop'.\n> Could not get unknown property 'nothing' for root project 'shop'.").replace('> Task :breaks FAILED\n', '')).failures;
  assert.deepEqual([script.text, script.line, script.task], ["Could not get unknown property 'nothing' for root project 'shop'.", 20, undefined]);
  const [test1] = read("FAILURE: Build failed with an exception.\n\n* What went wrong:\nExecution failed for task ':test'.\n> There were failing tests. See the report at: file:///D:/shop/build/reports/tests/test/index.html\n\n* Try:\n> Run with --scan\n").failures;
  assert.deepEqual([test1.text.slice(0, 24), test1.task, 'path' in test1], ['There were failing tests', ':test', false]);
});

test('with --continue there are several reasons', () => {
  const { failures } = read(`FAILURE: Build completed with 2 failures.

1: Task failed with an exception.
-----------
* Where:
Build file 'D:\\shop\\build.gradle' line: 20

* What went wrong:
Execution failed for task ':breaks'.
> The shelf is broken

* Try:
> Run with --stacktrace option to get the stack trace.
==============================================================================

2: Task failed with an exception.
-----------
* What went wrong:
Execution failed for task ':compileJava'.
> Compilation failed; see the compiler error output for details.

* Try:
> Run with --info option to get more log output.
==============================================================================

BUILD FAILED in 3s
`);
  assert.deepEqual(failures.map(({ text, task, line, isCompiler }) => [text, task, line, isCompiler]), [['The shelf is broken', ':breaks', 20, undefined], ['Compilation failed; see the compiler error output for details.', ':compileJava', undefined, true]]);
});

test('the errors of the compiler are told once, although Gradle 9 repeats them below its reason', () => {
  assert.deepEqual(read(COMPILER).failures.map(({ task, isCompiler }) => [task, isCompiler]), [[':compileJava', true]]);
  assert.deepEqual(consoleProblems(COMPILER).map(({ path: file, line, column, severity, text }) => [file, line, column, severity, text.split('\n')[0]]), [
    ['D:\\shop\\src\\main\\java\\shop\\Main.java', 5, 26, 'warning', '[deprecation] size() in Old has been deprecated'],
    ['D:\\shop\\src\\main\\java\\shop\\Main.java', 5, 31, 'error', 'incompatible types: int cannot be converted to String']]);
});

test('a file belongs to the task of its module and of its source set', () => {
  const steps = [':compileJava', ':processResources', ':web:compileJava', ':web:api:compileJava', ':compileTestJava', ':web:compileTestJava', ':compileIntegrationTestJava', ':kt:compileKotlin'].map(name => ({ path: name, state: 'done' }));
  const of = (file, more = {}, own = steps) => compilerOf(own, file, more.severity ?? 'warning');
  assert.equal(of('D:/shop/src/main/java/shop/Main.java'), ':compileJava');
  assert.equal(of('D:\\shop\\web\\src\\main\\java\\shop\\Page.java'), ':web:compileJava');
  assert.equal(of('D:/shop/web/api/src/main/java/Api.java'), ':web:api:compileJava');
  assert.equal(of('D:/shop/src/test/java/MainTest.java'), ':compileTestJava');
  assert.equal(of('D:/shop/web/src/test/java/PageTest.java'), ':web:compileTestJava');
  assert.equal(of('D:/shop/src/integrationTest/java/AllTest.java'), ':compileIntegrationTestJava');
  assert.equal(of('D:/shop/kt/src/main/kotlin/Main.kt'), ':kt:compileKotlin');
  // A task that had nothing to compile found nothing.
  assert.equal(of('D:/shop/src/main/java/Main.java', {}, [{ path: ':compileJava', state: 'noSource' }, { path: ':web:compileJava', state: 'failed' }]), ':web:compileJava');
  assert.equal(of('D:/shop/src/main/java/Main.java', {}, [{ path: ':classes', state: 'done' }]), undefined);
});

test('from Gradle 7 on a script writes how long each task took, beside the storage of the workbench', t => {
  const folder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-times-')), "it's 가"); t.after(() => fs.rmSync(path.dirname(folder), { recursive: true, force: true }));
  for (const old of ['6.9.4', '5.0', undefined, 'x']) { const none = gradleTimes(folder, old); assert.deepEqual([none.args, none.read().size, fs.existsSync(folder)], [[], 0, false]); }
  const made = gradleTimes(folder, '9.7.1'), [option, script] = made.args; assert.equal(option, '--init-script');
  const text = fs.readFileSync(script, 'utf8'), stamp = fs.statSync(script).mtimeMs;
  // Gradle reads the script with the encoding of the computer, so it has only ASCII, and a name cannot end the literal.
  assert.match(text, /^[\x09\x0a\x0d\x20-\x7e]*$/u); assert.match(text, /it\\'s \\uac00\/times\.txt'\)/u);
  assert.equal(made.read().size, 0);
  fs.appendFileSync(path.join(folder, 'times.txt'), ':compileJava\t751\n:web:classes\t0\nnothing\n:cut');
  assert.deepEqual([...made.read()], [[':compileJava', 751], [':web:classes', 0]]);
  // The next build starts anew with the same script: a stored configuration would be of no use with another one.
  assert.equal(gradleTimes(folder, '8.4').read().size, 0); assert.equal(fs.statSync(script).mtimeMs, stamp); assert.equal(fs.readFileSync(script, 'utf8'), timesScript(path.join(folder, 'times.txt')));
  fs.rmSync(folder, { recursive: true, force: true }); assert.equal(made.read().size, 0);
});

test('only a build is asked for the times, with the version that its launcher names', t => {
  const f = F.fixture(t), project = { root: f.root, uri: f.uri, name: 'fixture', jdk: f.javaHome, tool: 'gradle' }, tools = { javaHome: f.javaHome, gradleHome: f.gradleHome }, asked = [], times = version => { asked.push(version); return ['--init-script', 'times.init.gradle']; };
  const [launcher] = fs.readdirSync(path.join(f.gradleHome, 'lib')).filter(name => name.startsWith('gradle-launcher-')), plain = buildSpec(project, tools, [':classes']).args, { args } = buildSpec(project, tools, [':classes'], { times });
  assert.deepEqual(asked.map(version => `gradle-launcher-${version}.jar`), [launcher]); assert.equal(plain.includes('--init-script'), false);
  const at = args.indexOf('--init-script'); assert.equal(args[at + 1], 'times.init.gradle'); assert.ok(at > args.indexOf('org.gradle.launcher.GradleMain') && at < args.indexOf(':classes')); assert.deepEqual(args.filter((_, index) => index !== at && index !== at + 1), plain);
  // The search for the tasks has a script of its own.
  buildSpec(project, tools, [':help'], { discovery: true, output: path.join(f.root, 'out'), initFile: path.join(f.root, 'find.gradle'), times }); assert.equal(asked.length, 1);
});
