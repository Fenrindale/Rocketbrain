'use strict';

// What a run configuration starts: the command lines of the build tools, the session of a program without the Java engine, the
// steps before a launch and the fields of every kind.
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const Commands = require('../src/java/run-commands');
const Model = require('../src/java/run-configuration-model');
const { ProgramConsole, LAUNCH_OPTIONS } = require('../src/java/debug-console');
const { OWNER, PROCESS_TYPE, WINDOW, createProcessRuns } = require('../src/java/run-process');
const { createRunConfigurationRunner } = require('../src/java/run-configuration-runner');

const windows = process.platform === 'win32', exe = windows ? '.exe' : '';
// Removed at last, when the programs that ran there have gone.
const folder = t => { const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-run-'))); t.after(() => { t.after(() => fs.promises.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })); }); return root; };
const write = (root, name, text = '') => { const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const of = (type, values) => ({ ...Model.defaults(type), ...values });
// A folder that passes for a JDK, whose `java` is told but never started here.
const jdk = root => { for (const name of ['java', 'javac']) write(root, `jdk/bin/${name}${exe}`); write(root, 'jdk/release', 'JAVA_VERSION="21"\n'); return path.join(root, 'jdk'); };

test('Maven and Gradle run from the wrapper of the project, else from their home folder', t => {
  const root = folder(t), javaHome = path.join(root, 'jdk'), module = path.join(root, 'app', 'web'); fs.mkdirSync(path.join(root, 'app', '.git'), { recursive: true }); fs.mkdirSync(module);
  const values = of('maven', { command: 'clean "site stage"', workingDirectory: module, offline: true, skipTests: true, profiles: 'dev -slow', threads: '2', outputLevel: 'debug', failPolicy: 'end', vmArgs: '-Xmx1g', properties: [{ key: 'a', value: 'b c' }] });
  assert.throws(() => Commands.maven(values, { javaHome, env: {} }), /no Maven to run/u);
  const wrapper = write(root, 'app/.mvn/wrapper/maven-wrapper.jar');
  const line = Commands.maven(values, { javaHome, env: {} }).args;
  assert.deepEqual([line[0], line.includes('-Xmx1g'), line.slice(line.indexOf('-cp'))], [path.join(javaHome, 'bin', `java${exe}`), true, ['-cp', wrapper, 'org.apache.maven.wrapper.MavenWrapperMain', '--batch-mode', '--no-transfer-progress', '--offline', '--debug', '--fail-at-end', '-T', '2', '-DskipTests=true', '-Da=b c', '-P', 'dev,!slow', 'clean', 'site stage']]);
  assert.ok(line.includes(`-Dmaven.multiModuleProjectDirectory=${path.join(root, 'app')}`));
  const home = path.join(root, 'maven'), launcher = write(root, 'maven/boot/plexus-classworlds-2.8.0.jar'); write(root, 'maven/bin/m2.conf');
  assert.ok(Commands.maven({ ...values, mavenHome: home }, { javaHome }).args.includes(launcher));
  assert.throws(() => Commands.maven({ ...values, mavenHome: path.join(root, 'no') }, { javaHome }), /no Maven home/u);
  const gradle = of('gradle', { command: ':web:test --info', workingDirectory: module, vmArgs: '-Xmx2g' });
  assert.throws(() => Commands.gradle(gradle, { javaHome, env: {} }), /no Gradle to run/u);
  const jar = write(root, 'app/gradle/wrapper/gradle-wrapper.jar'), run = Commands.gradle(gradle, { javaHome, env: {} });
  assert.deepEqual([run.cwd, run.args.slice(run.args.indexOf('-cp'))], [path.join(root, 'app'), ['-cp', jar, 'org.gradle.wrapper.GradleWrapperMain', '-p', module, '--console=plain', '-Dorg.gradle.jvmargs=-Xmx2g', ':web:test', '--info']]);
});

test('npm runs beside its Node.js, and a script in its interpreter', t => {
  const root = folder(t), node = write(root, `node/node${exe}`), manager = write(root, windows ? 'node/node_modules/npm/bin/npm-cli.js' : 'lib/node_modules/npm/bin/npm-cli.js'), packageJson = write(root, 'web/package.json', '{"scripts":{"dev":"x"}}');
  if (!windows) fs.mkdirSync(path.join(root, 'node', 'node_modules'), { recursive: true });
  const run = Commands.npm(of('npm', { packageJson, scripts: 'dev', args: '--port 1', node, nodeOptions: '--inspect' }), { env: { PATH: 'old' } });
  assert.deepEqual([run.args, run.cwd, run.env.PATH], [[node, '--inspect', fs.realpathSync(manager), 'run', 'dev', '--', '--port', '1'], path.join(root, 'web'), path.join(root, 'node') + path.delimiter + 'old']);
  assert.deepEqual(Commands.npm(of('npm', { packageJson, command: 'ci', scripts: 'dev', node }), { env: {} }).args.slice(2), ['ci']);
  assert.throws(() => Commands.npm(of('npm', { packageJson, scripts: 'dev' }), { env: {} }), /no Node\.js to run/u);
  const script = (interpreter, more) => Commands.shell(of('shell', { interpreter, script: 'do it.sh', scriptOptions: 'a "b c"', scriptText: 'echo 1', ...more })).args;
  assert.deepEqual(script('/bin/bash', { interpreterOptions: '-e' }), ['/bin/bash', '-e', 'do it.sh', 'a', 'b c']);
  assert.deepEqual(script('C:/x/powershell.exe'), ['C:/x/powershell.exe', '-File', 'do it.sh', 'a', 'b c']);
  assert.deepEqual([script('/bin/bash', { scriptKind: 'text' }), script('pwsh', { scriptKind: 'text' })], [['/bin/bash', '-c', 'echo 1'], ['pwsh', '-Command', 'echo 1']]);
});

// A debug host that starts the adapters the extension registers, as Code OSS does.
function host(t, root) {
  const emitter = () => { const events = new EventEmitter(); const on = listener => { events.on('x', listener); return { dispose: () => events.off('x', listener) }; }; on.fire = value => events.emit('x', value); return on; };
  const started = emitter(), ended = emitter(), trackers = new Map(), factories = new Map(), sessions = [], asked = [], messages = [], terminals = [];
  let answer = true;
  const vscode = {
    EventEmitter: class { constructor() { this.event = emitter(); } fire(value) { this.event.fire(value); } dispose() {} },
    DebugAdapterInlineImplementation: class { constructor(adapter) { this.adapter = adapter; } }, Uri: { parse: text => ({ toString: () => text }) },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: { scheme: 'file', fsPath: root } }], getWorkspaceFolder: () => undefined, saveAll: async () => { messages.push('saved'); } },
    window: { activeTextEditor: undefined, createTerminal(options) { const terminal = { options, sent: [], sendText(text) { this.sent.push(text); }, show(keep) { this.keep = keep; } }; terminals.push(terminal); return terminal; }, onDidCloseTerminal: emitter() },
    env: { openExternal: async uri => { messages.push(String(uri)); return true; } },
    commands: { async executeCommand(id, argument) { asked.push([id, argument]); return answer; } },
    debug: { onDidStartDebugSession: started, onDidTerminateDebugSession: ended,
      registerDebugAdapterDescriptorFactory(type, factory) { factories.set(type, factory); return { dispose: () => factories.delete(type) }; },
      registerDebugAdapterTrackerFactory(type, factory) { trackers.set(type, factory); return { dispose() {} }; },
      async startDebugging(_folder, configuration, options) {
        const session = { id: `s${sessions.length}`, type: configuration.type, configuration: { ...configuration, noDebug: options.noDebug === true }, output: '' };
        sessions.push(session); session.tracker = trackers.get(configuration.type)?.createDebugAdapterTracker(session);
        const factory = factories.get(configuration.type);
        if (!factory) { started.fire(session); return true; }
        const { adapter } = factory.createDebugAdapterDescriptor(session); let seq = 0; session.adapter = adapter;
        return new Promise(resolve => {
          adapter.onDidSendMessage(message => {
            if (message.event === 'output') session.output += message.body.output;
            if (message.event === 'initialized') { adapter.handleMessage({ type: 'request', seq: ++seq, command: 'launch', arguments: {} }); adapter.handleMessage({ type: 'request', seq: ++seq, command: 'configurationDone' }); }
            if (message.type === 'response' && message.command === 'launch') { if (message.success) started.fire(session); resolve(message.success); }
            if (message.event === 'terminated') { ended.fire(session); }
          });
          adapter.handleMessage({ type: 'request', seq: ++seq, command: 'initialize' });
        });
      },
      async stopDebugging(session) { messages.push(`stop ${session.configuration.name}`); if (session.adapter) session.adapter.handleMessage({ type: 'request', seq: 99, command: 'disconnect', arguments: { terminateDebuggee: true } }); else ended.fire(session); } }
  };
  t.after(() => { for (const session of sessions) session.adapter?.dispose(); });
  return { vscode, sessions, asked, messages, terminals, ended, set answer(value) { answer = value; } };
}
const until = async check => { for (let i = 0; i < 400; i++) { const value = check(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 25)); } throw Error('It did not happen.'); };

test('a program that is no Java program has a session with its console, its input, its output file and its exit code', async t => {
  const root = folder(t), f = host(t, root), runs = createProcessRuns(f.vscode); t.after(() => runs.dispose());
  const input = write(root, 'in.txt', 'typed\n'), saveTo = path.join(root, 'logs', 'out.txt');
  const run = script => ({ args: [process.execPath, '-e', script], cwd: root, encoding: 'UTF-8' });
  const { finished } = await runs.run({ name: 'One', owner: 'one', window: { activate: false }, ...run("let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{console.log('got '+s.trim()+' '+process.env.RB_A+' '+process.env.RB_OUTER);process.exit(3)})"), env: { RB_A: '한글' }, options: { input, saveTo, inherit: false } });
  assert.equal(await finished, 3);
  const [session] = f.sessions;
  assert.match(session.output, /got typed 한글 undefined/u);
  assert.deepEqual([session.type, session.configuration[OWNER], session.configuration[WINDOW], session.configuration.noDebug], [PROCESS_TYPE, 'one', { activate: false }, true]);
  assert.ok(!JSON.stringify(session.configuration).includes('RB_A'), 'the program is not told in the session');
  await until(() => fs.existsSync(saveTo) && fs.readFileSync(saveTo, 'utf8').includes('got typed 한글'));
  await assert.rejects(runs.run({ name: 'None', args: [path.join(root, 'none')], cwd: root }), /could not be started/u);
  await assert.rejects(f.vscode.debug.startDebugging(undefined, { type: PROCESS_TYPE, name: 'x' }, {}), /from its run configuration/u);
  // A line for cmd.exe goes there as it is.
  if (windows) {
    const file = write(root, 'two words.cmd', '@echo off\r\necho [%~1] [%~2]\r\nexit /b 5\r\n'), line = Commands.npm(of('npm', { packageJson: write(root, 'package.json', '{}'), command: 'a b', node: write(root, 'node.exe'), manager: file }));
    const batch = await runs.run({ name: 'Batch', ...line, cwd: root, encoding: 'UTF-8' });
    assert.equal(await batch.finished, 5); assert.match(f.sessions.at(-1).output, /\[a b\] \[\]/u);
  }
});

test('work done here shows in a session with its own lines only, its exit code and its stop', async t => {
  const root = folder(t), f = host(t, root), runs = createProcessRuns(f.vscode); t.after(() => runs.dispose());
  const done = await runs.run({ name: 'Script', owner: 'script', task: async ({ write }) => { write('first\n'); write('wrong\n', 'stderr'); return 2; } });
  assert.equal(await done.finished, 2);
  assert.equal(f.sessions.at(-1).output, 'first\nwrong\n');
  const failed = await runs.run({ name: 'Broken', task: async () => { throw Error('No data source.'); } });
  assert.equal(await failed.finished, 1);
  assert.equal(f.sessions.at(-1).output, 'No data source.\n');
  // Without a configuration it starts again from what it was started with, or as it says itself.
  const before = f.sessions.length; assert.equal(await runs.rerun(f.sessions[0]), false, 'a configuration does it'); assert.equal(await runs.rerun(f.sessions.at(-1)), true); await until(() => f.sessions.at(-1).output === 'No data source.\n'); assert.equal(f.sessions.length, before + 1);
  let again = 0; await (await runs.run({ name: 'Own', again: async () => { again += 1; }, task: async () => 0 })).finished; assert.equal(await runs.rerun(f.sessions.at(-1)), true); assert.equal(again, 1); assert.equal(await runs.rerun({ type: 'node' }), false); f.sessions.length = 2;
  let stopped;
  const long = await runs.run({ name: 'Long', task: ({ signal }) => new Promise(resolve => signal.addEventListener('abort', () => { stopped = true; resolve(130); })) });
  await until(() => f.sessions.length === 3);
  await f.vscode.debug.stopDebugging(f.sessions.at(-1));
  assert.equal(await long.finished, 130);
  assert.equal(stopped, true);
});

test('the project folder of the configurations has a capital drive letter, as Windows writes it', t => {
  const { registerRunConfigurations } = require('../src/java/run-configurations-vscode');
  const none = { dispose() {} }, event = () => none;
  const vscode = { workspace: { isTrusted: true, workspaceFolders: [{ uri: { scheme: 'file', fsPath: 'd:\\work\\demo' } }], onDidChangeWorkspaceFolders: event, onDidGrantWorkspaceTrust: event },
    debug: { registerDebugAdapterDescriptorFactory: () => none, onDidStartDebugSession: event, onDidTerminateDebugSession: event }, window: {}, commands: {} };
  const memory = new Map(), context = { workspaceState: { get: (key, fallback) => memory.get(key) ?? fallback, update: async (key, value) => { memory.set(key, value); } }, secrets: { get: async () => undefined, store: async () => {} } };
  const runs = registerRunConfigurations(vscode, { context, java: { workbench: { getSnapshot: () => ({ projects: [] }) } }, delay: 60000 });
  t.after(() => runs.dispose());
  assert.equal(runs.store.root(), 'D:\\work\\demo');
});

test('a JAR file starts with -jar, whatever the debugger made of it', () => {
  const started = [], console = new ProgramConsole({ send() {}, write() {}, done() {}, encoding: 'UTF-8', options: { jar: 'C:\\a b.jar' }, start: ({ launch }) => { started.push(launch.args); return { started: () => new Promise(() => {}), kill() {} }; } });
  console.launch({ seq: 1, arguments: { args: ['java', '-Xmx1g', '-cp', 'C:\\a b.jar', 'demo.App', 'x'], cwd: '.', env: {} } });
  assert.deepEqual(started, [['java', '-Xmx1g', '-jar', 'C:\\a b.jar', 'x']]);
});

function fixture(t, rows, more = {}) {
  const root = folder(t), f = host(t, root), starts = [], tests = [], builds = [], javaHome = jdk(root);
  const project = { uri: pathToFileURL(root).href, name: 'shop', root, jdk: javaHome, sourceRoots: [{ path: path.join(root, 'src') }] };
  const all = rows(root).map(item => ({ id: item.name, folder: '', ...item, values: of(item.type, { projectUri: project.uri, ...item.values }) }));
  const store = { root: () => root, projects: () => [project], list: () => all, get: id => all.find(item => item.id === id), read: async id => all.find(item => item.id === id) };
  let result = 'SUCCEED';
  const java = { async start() {}, getState: () => ({ javaHome }), async executeWorkspaceCommand(_id, text) { builds.push(JSON.parse(text)); return result; } };
  const workbench = { getSnapshot: () => ({ projects: [project] }), buildTools: () => ({}), async start(options) { starts.push(options); const session = { id: 'java-' + starts.length, type: 'rocketbrain-java', configuration: { [OWNER]: options.configurationId } }; return { runId: 'r', sessionId: session.id }; } };
  const testing = { snapshot: () => ({ state: 'ready', projects: [{ id: 'p', framework: 'junit', workspace: root }], tests: [{ id: '1', nativeId: 'n1', projectId: 'p', className: 'demo.CasesTest' }, { id: '2', parentId: '1', nativeId: 'n2', projectId: 'p', className: 'demo.CasesTest', methodName: 'adds' }, { id: '3', nativeId: 'n3', projectId: 'p', className: 'other.MoreTest' }] }), async run(options) { tests.push(options); return { projects: [{ summary: { testsFailed: 1 } }] }; } };
  const processes = createProcessRuns(f.vscode), runner = createRunConfigurationRunner(f.vscode, { store, java, workbench, processes, testing: () => testing, ...more });
  t.after(() => { runner.dispose(); processes.dispose(); });
  return { ...f, root, project, javaHome, runner, starts, tests, builds, all, testing, set result(value) { result = value; }, set answer(value) { f.answer = value; } };
}
test('a Database Script runs its SQL on its data sources and its lines go to its Run window session', async t => {
  const asked = [];
  const scripts = { async run({ write, ...request }) { asked.push(request); write('[time] SELECT $PROJECT_DIR$\n'); return 0; } };
  const f = fixture(t, () => [{ type: 'database-script', name: 'Load', values: { targets: [{ id: 'demo', namespace: 'main' }], scriptText: 'SELECT $PROJECT_DIR$', activate: false } }],
    { databaseScripts: () => scripts });
  const started = await f.runner.run('Load');
  assert.equal(await started.finished, 0);
  assert.deepEqual(asked, [{ targets: [{ id: 'demo', namespace: 'main' }], scriptMode: 'text', scriptText: 'SELECT $PROJECT_DIR$', files: [], signal: asked[0].signal }]);
  const session = f.sessions.at(-1);
  assert.equal(session.output, '[time] SELECT $PROJECT_DIR$\n');
  // Its Run tab has the database icon.
  assert.deepEqual([session.configuration.name, session.configuration[OWNER], session.configuration[WINDOW].activate, session.configuration[WINDOW].icon], ['Load', 'Load', false, 'database']);
  await assert.rejects(f.runner.run('Load', { debug: true }), /cannot be debugged/u);
});

test('an HTTP Request sends all requests of its file or one, and its window shows the answers', async t => {
  const asked = [], requests = { async open(request) { asked.push(request); return { id: 'h1', task: async signal => { asked.push(signal instanceof AbortSignal); return 0; } }; } };
  const f = fixture(t, root => [{ type: 'http', name: 'a | list', values: { file: write(root, 'a.http', 'GET x.example'), runType: 'one', request: 'list', index: '2', environment: 'dev', focus: true } }], { requests: () => requests }), file = path.join(f.root, 'a.http');
  assert.equal(await (await f.runner.run('a | list')).finished, 0); const { configuration } = f.sessions.at(-1), [{ name, runType, request, index, environment }] = asked;
  assert.deepEqual([{ name, file: asked[0].file, runType, request, index, environment }, asked[1]], [{ name: 'a | list', file, runType: 'one', request: 'list', index: '2', environment: 'dev' }, true]);
  assert.deepEqual([configuration[OWNER], configuration[WINDOW].type, configuration[WINDOW].icon, configuration[WINDOW].httpRun, configuration[WINDOW].focus], ['a | list', 'http', 'http', 'h1', true]);
  await assert.rejects(f.runner.run('a | list', { debug: true }), /cannot be debugged/u); await assert.rejects(f.runner.run('a | list', { coverage: true }), /coverage/iu);
});

const shell = (name, script, more = {}) => ({ type: 'shell', name, values: { scriptKind: 'file', script, interpreter: process.execPath, terminal: false, ...more } });

test('a Java program starts with the fields of its configuration after its build', async t => {
  const f = fixture(t, root => [{ type: 'application', name: 'Web', values: { mainClass: 'demo.Web', projectName: 'shop', args: '"$ModuleName$ one" 2', vmArgs: '-Xmx1g', workingDirectory: '$PROJECT_DIR$/run', env: { A: '$ProjectName$' }, envFiles: ['.env'], redirect: true, input: 'in.txt', saveOutput: true, outputFile: 'out.txt', shorten: 'argfile', changeClasspath: true, classpath: [{ path: 'lib/a.jar' }], focus: true, steps: [{ kind: 'build' }, { kind: 'browser', url: 'http://localhost/$ModuleName$' }] } },
    { type: 'spring-boot', name: 'Boot', values: { mainClass: 'demo.Boot', profiles: 'dev, local', properties: [{ key: 'a', value: '$ModuleName$', enabled: true }, { key: 'b', value: '', enabled: false }], hideBanner: true, steps: [] } }]);
  write(f.root, '.env', 'B=2\nA=0\n'); fs.mkdirSync(path.join(f.root, 'run'));
  const run = await f.runner.run('Web', { debug: true }), [start] = f.starts, { launch } = start, cwd = path.join(f.root, 'run');
  assert.deepEqual([run.configurationId, run.debug, start.configurationId, start.debug, start.prepared], ['Web', true, 'Web', true, true]);
  assert.deepEqual([launch.args, launch.vmArgs, launch.cwd, launch.env], [['shop one', '2'], ['-Xmx1g'], cwd, { A: path.basename(f.root), B: '2' }]);
  assert.deepEqual([launch.settings.rocketbrainBuild, launch.settings.shortenCommandLine, launch.settings.rocketbrainClasspath.changes, launch.settings[LAUNCH_OPTIONS]], ['none', 'argfile', [{ path: path.join(f.root, 'lib', 'a.jar') }], { input: path.join(cwd, 'in.txt'), saveTo: path.join(cwd, 'out.txt') }]);
  assert.deepEqual([f.builds, f.messages, launch.settings[WINDOW].focus], [[{ mainClass: 'demo.Web', projectName: 'shop', isFullBuild: false }], ['saved', 'http://localhost/shop'], true]);
  await f.runner.run('Boot');
  assert.deepEqual(f.starts[1].launch.spring, { profiles: ['dev', 'local'], profileSource: 'jvm', properties: [{ key: 'a', value: 'shop', source: 'jvm' }] });
  assert.deepEqual(f.starts[1].launch.vmArgs, ['-XX:TieredStopAtLevel=1', '-Dspring.main.banner-mode=OFF']);
  f.result = 'WITH_ERROR';
  await assert.rejects(f.runner.run('Web'), /the build found errors/u);
  assert.equal(f.starts.length, 2);
});

test('with coverage a program gets the agent, tests get their filter, and the last way of starting is kept', async t => {
  const measured = [], coverage = { begin: request => { measured.push(request); return { argument: '-javaagent:jacoco', settings: { rocketbrainCoverage: { id: 'one' } } }; } };
  const f = fixture(t, root => [{ type: 'application', name: 'Web', values: { mainClass: 'demo.Web', vmArgs: '-Xmx1g', coverageInclude: [{ name: 'demo.*', enabled: true }], steps: [] } }, { type: 'junit', name: 'Cases', values: { testKind: 'class', className: 'demo.CasesTest', coverageExclude: [{ name: 'demo.Old', enabled: true }], steps: [] } },
    { type: 'jar', name: 'Jar', values: { jar: write(root, 'a.jar'), steps: [] } }, { type: 'application', name: 'Asks', values: { mainClass: 'demo.Web', showSettings: true } }], { coverage: () => coverage });
  assert.equal(f.runner.lastMode('Web'), undefined); await f.runner.run('Web', { coverage: true });
  const [{ launch }] = f.starts; assert.deepEqual([launch.vmArgs, launch.settings[WINDOW].coverage, launch.settings.rocketbrainCoverage], [['-javaagent:jacoco', '-Xmx1g'], true, { id: 'one' }]);
  assert.deepEqual(measured, [{ name: 'Web', include: [{ name: 'demo.*', enabled: true }], exclude: [] }]);
  await f.runner.run('Cases', { coverage: true }); assert.deepEqual([f.tests[0].coverage, f.tests[0].measures], [true, { include: [], exclude: [{ name: 'demo.Old', enabled: true }] }]);
  await assert.rejects(f.runner.run('Jar', { coverage: true }), /coverage cannot be measured/u);
  await f.runner.run('Asks', { coverage: true }); assert.deepEqual(f.asked.at(-1)[1], { selectedId: 'Asks', run: true, debug: false, coverage: true });
  assert.deepEqual(['Web', 'Cases', 'Asks', 'Jar'].map(id => f.runner.lastMode(id)), ['coverage', 'coverage', 'coverage', undefined]);
  await f.runner.run('Web'); assert.deepEqual([f.runner.lastMode('Web'), f.starts[1].launch.vmArgs, f.starts[1].launch.settings[WINDOW].coverage], ['run', ['-Xmx1g'], undefined]); await f.runner.run('Web', { debug: true }); assert.equal(f.runner.lastMode('Web'), 'debug');
});

test('what stands before a launch ends first, and its failure keeps the program from starting', async t => {
  const f = fixture(t, root => [shell('Good', write(root, 'good.js', 'setTimeout(()=>require("fs").writeFileSync("good.txt","1"),300)')), shell('Bad', write(root, 'bad.js', 'process.exit(2)')),
    shell('After', write(root, 'after.js', 'console.log(require("fs").existsSync("good.txt"))'), { steps: [{ kind: 'configuration', id: 'Good' }] }), shell('Never', write(root, 'never.js', ''), { steps: [{ kind: 'configuration', id: 'Bad' }] }),
    shell('Round', write(root, 'round.js', ''), { steps: [{ kind: 'configuration', id: 'Round' }] }), { type: 'compound', name: 'All', values: { configurations: ['Good', 'Bad'] } }]);
  const after = await f.runner.run('After');
  assert.equal(await after.finished, 0); assert.match(f.sessions.at(-1).output, /true/u);
  assert.equal(await f.runner.run('Never'), undefined); assert.equal(f.sessions.at(-1).configuration.name, 'Bad');
  await assert.rejects(f.runner.run('Round'), /before itself/u);
  const all = await f.runner.run('All');
  assert.deepEqual([await all.finished, f.sessions.slice(-2).map(item => item.configuration.name)], [2, ['Good', 'Bad']]);
  await assert.rejects(f.runner.run('Good', { debug: true }), /cannot be debugged/u);
  await assert.rejects(f.runner.run('Gone'), /no longer exists/u);
});

test('an external tool before a launch is told by its name, and a program does not start without the tool', async t => {
  const asked = [], externalTools = { async before(name, context) { asked.push([name, context.moduleRoot]); return name !== 'Tool_Mine_Bad'; } };
  const rows = () => ['Good', 'Bad'].map(name => ({ name, type: 'shell', values: { scriptKind: 'text', scriptText: 'echo 1', terminal: true, steps: [{ kind: 'external', tool: `Tool_Mine_${name}` }] } }));
  const f = fixture(t, rows, { externalTools: () => externalTools }); await f.runner.run('Good'); assert.equal(f.terminals.length, 1); assert.equal(await f.runner.run('Bad'), undefined); assert.equal(f.terminals.length, 1);
  assert.deepEqual(asked, [['Tool_Mine_Good', f.root], ['Tool_Mine_Bad', f.root]]);
  await assert.rejects(fixture(t, rows).runner.run('Good'), /external tools have not started/u);
});

test('started again, a configuration ends its earlier run unless it may run beside itself', async t => {
  const f = fixture(t, root => { const script = write(root, 'wait.js', 'setInterval(()=>{},1000)'); return [shell('One', script), shell('Many', script, { allowMultiple: true })]; });
  await f.runner.run('One'); await f.runner.run('One');
  assert.deepEqual(f.messages.filter(text => text !== 'saved'), ['stop One']);
  await f.runner.run('Many'); await f.runner.run('Many');
  assert.deepEqual([f.messages.filter(text => text !== 'saved'), f.sessions.length], [['stop One'], 4]);
});

test('tests, a JAR file, a remote JVM and a terminal script start with their own fields', async t => {
  const f = fixture(t, root => [{ type: 'junit', name: 'Cases', values: { testKind: 'method', className: 'demo.CasesTest', methodName: 'adds', vmArgs: '-ea -Xmx1g', env: { A: '1' }, workingDirectory: '$MODULE_WORKING_DIR$', steps: [] } }, { type: 'junit', name: 'Package', values: { testKind: 'package', packageName: 'demo', steps: [] } }, { type: 'junit', name: 'None', values: { className: 'demo.Gone', steps: [] } },
    { type: 'remote', name: 'There', values: { host: 'build', port: '8000' } }, shell('Term', write(root, 'x.js', ''), { terminal: true, scriptOptions: 'a', focus: true }), { type: 'shell', name: 'Text', values: { scriptKind: 'text', scriptText: 'echo 1', workingDirectory: root } }, { type: 'jar', name: 'Asks', values: { jar: write(root, 'a.jar'), showSettings: true } }]);
  // What the tests of a configuration run with, when some of them run again by themselves.
  assert.deepEqual(await f.runner.settingsOfTests('Cases'), { name: 'Cases', owner: 'Cases', jvmArgs: ['-ea', '-Xmx1g'], env: { A: '1' }, inheritEnv: true, workingDirectory: f.root });
  assert.deepEqual([await f.runner.settingsOfTests('There'), await f.runner.settingsOfTests('gone')], [undefined, undefined]);
  const cases = await f.runner.run('Cases', { debug: true });
  assert.deepEqual(f.tests, [{ includeIds: ['n2'], debug: true, name: 'Cases', owner: 'Cases', jvmArgs: ['-ea', '-Xmx1g'], env: { A: '1' }, inheritEnv: true, workingDirectory: f.root }]);
  assert.equal(await cases.finished, 1);
  await f.runner.run('Package'); assert.deepEqual(f.tests[1].includeIds, ['n1']);
  await assert.rejects(f.runner.run('None'), /No tests were found/u);
  const there = await f.runner.run('There'), { configuration } = f.sessions.at(-1);
  assert.deepEqual([there.debug, configuration.request, configuration.hostName, configuration.port, configuration.sourcePaths, configuration[OWNER]], [true, 'attach', 'build', 8000, [path.join(f.root, 'src')], 'There']);
  await f.runner.run('Term'); await f.runner.run('Text');
  assert.deepEqual([f.terminals[0].options.shellPath, f.terminals[0].options.shellArgs, f.terminals[0].keep, f.terminals[1].options.cwd, f.terminals[1].sent], [process.execPath, [path.join(f.root, 'x.js'), 'a'], false, f.root, ['echo 1']]);
  // Show this page: the dialog comes first, and starts the configuration itself.
  assert.equal(await f.runner.run('Asks'), undefined);
  assert.deepEqual(f.asked.at(-1), ['rocketbrain.desktop.runConfigurationsDialog', { selectedId: 'Asks', run: true, debug: false }]);
});

test('tests of a configuration that still run end before it starts again, and another run is left alone', async t => {
  const f = fixture(t, () => [{ type: 'junit', name: 'Cases', values: { testKind: 'class', className: 'demo.CasesTest', steps: [] } }]), stopped = []; let sessions = [{ id: 'r1', state: 'running', owner: 'Cases', debug: true }], state = 'running';
  Object.assign(f.testing, { testResults: { snapshot: () => ({ sessions }) }, stopRun: async id => { stopped.push(id); sessions = []; state = 'ready'; }, discover: async () => { throw Error('Wait for the tests to end.'); } }); const { snapshot } = f.testing; f.testing.snapshot = () => ({ ...snapshot(), state });
  await f.runner.run('Cases', { debug: true }); assert.deepEqual([stopped, f.tests.length], [['r1'], 1]);
  sessions = [{ id: 'r2', state: 'running', owner: 'Other', debug: true }]; state = 'running'; await assert.rejects(f.runner.run('Cases', { debug: true }), /Wait for the tests/u); assert.deepEqual([stopped, f.tests.length], [['r1'], 1]);
});
