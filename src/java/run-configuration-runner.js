'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const Commands = require('./run-commands');
const { consoleEncoding } = require('./console-encoding');
const { LAUNCH_OPTIONS } = require('./debug-console');
const { independentJavaExecutable } = require('./debug-runtime');
const Model = require('./run-configuration-model');
const { Cancelled, expand, macroContext } = require('./run-macros');
const { OWNER, WINDOW } = require('./run-process');
const { buildBefore } = require('./build-window');

// Starts a run configuration of any kind: first what stands before the launch, then the program with the fields of the
// configuration, its macros replaced by what they stand for now.

// The kinds of configurations whose coverage can be measured.
const COVERED = ['application', 'spring-boot', 'junit', 'testng'];
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_RUN_CONFIGURATION' });
const java = process.platform === 'win32' ? 'java.exe' : 'java';
// The Java part takes the token of a build off again; an engine without it (engineBuilds) would get it as an argument.
const build = (java, request, stopped) => java.executeWorkspaceCommand('vscode.java.buildWorkspace', JSON.stringify(request), ...stopped && java.engineBuilds ? [stopped] : []);

function createRunConfigurationRunner(vscode, { store, java: engine, workbench, processes, testing = () => null, temporaryStart = null, artifacts = null, output = null, databaseScripts = () => null, coverage = () => null, requests = () => null, externalTools = () => null }) {
  const active = new Map(), endings = new Map();
  // How a program of the Java debugger ends is told by its session, which may be over before anybody asks.
  const ending = id => {
    let found = endings.get(id);
    if (!found) {
      found = {}; found.finished = new Promise(resolve => { found.end = resolve; });
      endings.set(id, found);
      if (endings.size > 100) endings.delete(endings.keys().next().value);
    }
    return found;
  };
  const subscriptions = [
    vscode.debug.onDidStartDebugSession?.(session => {
      const id = session.configuration?.[OWNER];
      if (id) active.set(session, id);
    }),
    vscode.debug.onDidTerminateDebugSession?.(session => { active.delete(session); ending(session.id).end(undefined); }),
    vscode.debug.registerDebugAdapterTrackerFactory?.('rocketbrain-java', { createDebugAdapterTracker: session => session.configuration?.[OWNER] ? {
      onDidSendMessage(message) { if (message.type === 'event' && message.event === 'exited') ending(session.id).end(message.body?.exitCode); } } : undefined })
  ].filter(Boolean);
  const trusted = () => { if (!vscode.workspace.isTrusted) throw fail('Trust this workspace before running its configurations.'); };
  const folderOf = uri => uri && vscode.workspace.getWorkspaceFolder(vscode.Uri.parse(uri)) || vscode.workspace.workspaceFolders?.[0];
  const ownJava = value => { const home = value || workbench.getSnapshot().projects.find(item => item.jdk)?.jdk || engine.getState().javaHome; if (!home) throw fail('Choose a JDK for the project.'); return path.dirname(path.dirname(independentJavaExecutable(path.join(home, 'bin', java)))); };

  async function expanded(values, context) {
    const read = value => expand(value, context), result = { ...values };
    for (const [key, value] of Object.entries(values)) if (typeof value === 'string' && !['projectUri', 'projectName', 'module', 'scriptText'].includes(key)) result[key] = await read(value);
    if (values.env) {
      const env = {};
      for (const file of values.envFiles ?? []) {
        const name = path.resolve(context.root ?? '', await read(file));
        try { Object.assign(env, Model.envFile(fs.readFileSync(name, 'utf8'))); } catch { throw fail(`There is no file ${name}.`); }
      }
      for (const [name, value] of Object.entries(values.env)) env[name] = await read(value);
      result.env = env;
    }
    if (values.classpath) result.classpath = await Promise.all(values.classpath.map(async item => ({ ...item, path: path.resolve(context.root ?? '', await read(item.path)) })));
    if (values.properties) result.properties = await Promise.all(values.properties.map(async item => ({ ...item, value: await read(item.value) })));
    return result;
  }
  const inFolder = (file, folder) => file ? path.resolve(folder ?? '', file) : '';
  const consoleOptions = (values, folder) => ({ ...(values.parentEnv === false && { inherit: false }), ...(values.redirect && values.input && { input: inFolder(values.input, folder) }),
    ...(values.saveOutput && values.outputFile && { saveTo: inFolder(values.outputFile, folder) }) });
  const measures = values => ({ include: values.coverageInclude, exclude: values.coverageExclude }), lastModes = new Map();
  // The way a configuration was started last is the one its window offers first.
  const started = (id, mode) => { lastModes.set(id, mode === 'coverage' ? 'coverage' : mode ? 'debug' : 'run'); };
  const windowOptions = (values, type) => ({ type, activate: values.activate, focus: values.focus, stdout: values.showStdout, stderr: values.showStderr });

  // Started again, a configuration ends the run before it, unless it may run beside itself.
  const mayEnd = async row => await Promise.resolve(vscode.commands.executeCommand('rocketbrain.desktop.debug.parallel', row.name)).catch(() => true) !== false;
  async function finishEarlier(row, debug) {
    const earlier = [...active].filter(([, id]) => id === row.id).map(([session]) => session);
    if (!earlier.length || row.values.allowMultiple) return true;
    if (earlier.some(session => !session.configuration.noDebug !== debug) && !await mayEnd(row)) return false;
    await Promise.all(earlier.map(session => vscode.debug.stopDebugging(session)));
    for (let turns = 0; earlier.some(session => active.has(session)) && turns < 200; turns++) await new Promise(resolve => setTimeout(resolve, 50));
    if (earlier.some(session => active.has(session))) throw fail('The earlier run of this configuration has not ended.');
    return true;
  }
  const runProcess = async (row, values, program) => {
    if (!await finishEarlier(row, false)) return undefined;
    const { options, ...rest } = program, cwd = rest.cwd || values.workingDirectory || store.root();
    return processes.run({ name: row.name, owner: row.id, folder: folderOf(values.projectUri), window: windowOptions(values, row.type), encoding: 'UTF-8', ...rest, cwd, env: { ...rest.env, ...values.env }, options: { ...options, ...consoleOptions(values, cwd) } });
  };

  // One thing before the launch. False ends the run.
  async function before(step, row, context, trail, quiet) {
    if (['build', 'buildNoCheck', 'buildProject'].includes(step.kind)) {
      await engine.start();
      const own = step.kind !== 'buildProject' && { mainClass: row.values.mainClass || '', projectName: row.values.projectName || row.values.module || '' };
      const compile = stopped => build(engine, { mainClass: '', projectName: '', ...own, isFullBuild: false }, stopped);
      const good = engine.builds ? await buildBefore(engine.builds, compile, { isQuiet: quiet }) : [1, 'SUCCEED'].includes(await compile());
      if (step.kind === 'buildNoCheck' || good) return true;
      // The Build tool window has opened with the errors.
      if (engine.builds) return false;
      void vscode.commands.executeCommand('workbench.actions.view.problems');
      throw fail(`${row.name} was not started: the build found errors.`);
    }
    if (step.kind === 'configuration') {
      if (trail.includes(step.id)) throw fail('A configuration cannot be run before itself.');
      const started = await run(step.id, { trail, quiet });
      return Boolean(started) && (await started.finished ?? 0) === 0;
    }
    if (step.kind === 'browser') { await vscode.env.openExternal(vscode.Uri.parse(await expand(step.url, context), true)); return true; }
    if (step.kind === 'artifact') { if (!artifacts) throw fail('There is no artifact to build.'); return await artifacts(step.name) !== false; }
    if (step.kind === 'external') { const tools = externalTools(); if (!tools) throw fail('The external tools have not started.'); return tools.before(step.tool, context); }
    const type = step.kind, values = await expanded(Model.shape(type, type === 'npm' ? { packageJson: step.packageJson, command: step.command || 'run', scripts: step.script, args: step.scriptArgs } : { command: step.command, workingDirectory: step.workingDirectory }), context);
    const title = type === 'npm' ? `${values.command} ${values.scripts}`.trim() : values.command, started = await processes.run({ name: `${row.name}: ${title}`, folder: folderOf(), encoding: 'UTF-8', ...command(type, values), window: windowOptions(values, row.type) });
    return await started.finished === 0;
  }
  function command(type, values) {
    if (type === 'npm') { const line = Commands.npm(values); return { ...line, env: { ...line.env, ...values.env } }; }
    const tools = workbench.buildTools(), home = ownJava(values.jre || type === 'maven' && tools.mavenRunnerJavaHome);
    const encoding = consoleEncoding(vscode), line = type === 'maven' ? Commands.maven(values, { javaHome: home, mavenHome: tools.mavenHome, encoding }) : Commands.gradle(values, { javaHome: home, gradleHome: tools.gradleHome, encoding });
    return { cwd: values.workingDirectory, encoding, ...line, env: { ...Commands.javaEnvironment(home), ...line.env, ...values.env } };
  }

  async function program(row, values, debug, context, covered) {
    const spring = row.type === 'spring-boot', vmArgs = Model.split(values.vmArgs), project = context.project, jre = values.jre || project?.jdk;
    if (spring) {
      if (!values.noOptimization && !vmArgs.some(value => value.startsWith('-XX:TieredStopAtLevel'))) vmArgs.unshift('-XX:TieredStopAtLevel=1');
      if (values.debugOutput) vmArgs.push('-Ddebug');
      if (values.hideBanner) vmArgs.push('-Dspring.main.banner-mode=OFF');
    }
    const cwd = values.workingDirectory ? path.resolve(context.root ?? '', values.workingDirectory) : project?.root, names = (values.profiles ?? '').split(',').map(item => item.trim()).filter(Boolean);
    const changes = values.changeClasspath ? values.classpath : [], measured = covered ? coverage().begin({ name: row.name, ...measures(values) }) : undefined;
    if (measured) vmArgs.unshift(measured.argument);
    const started = await workbench.start({ ...(row.temporary ? { record: { id: row.id, name: row.name, projectUri: values.projectUri, mainClass: values.mainClass, projectName: values.projectName, javaHome: jre } } : { configurationId: row.id }),
      debug, prepared: true, parallel: values.allowMultiple, launch: { projectUri: values.projectUri, javaHome: jre && ownJava(jre), args: Model.split(values.args), vmArgs, env: values.env, cwd,
        spring: spring ? { profiles: names, profileSource: names.length ? values.profileSource : null, properties: values.properties.filter(item => item.enabled).map(item => ({ key: item.key, value: item.value, source: values.profileSource })) } : null,
        settings: { rocketbrainBuild: 'none', [OWNER]: row.id, [WINDOW]: { ...windowOptions(values, row.type), ...measured && { coverage: true } }, ...measured?.settings, [LAUNCH_OPTIONS]: consoleOptions(values, cwd), ...(values.shorten && { shortenCommandLine: values.shorten }),
          ...((changes.length || values.noModulePath) && { rocketbrainClasspath: { changes, noModulePath: values.noModulePath } }) } } });
    return started && { ...started, finished: ending(started.sessionId).finished };
  }
  async function jar(row, values, debug, context) {
    const file = path.resolve(context.root ?? '', values.jar), home = ownJava(values.jre || context.project?.jdk), cwd = values.workingDirectory || path.dirname(file), vmArgs = Model.split(values.vmArgs), args = Model.split(values.args);
    const encoding = consoleEncoding(vscode);
    if (!debug) return runProcess(row, { ...values, workingDirectory: cwd }, { encoding, args: [path.join(home, 'bin', java), ...vmArgs, ...['stdout', 'stderr', 'stdin'].map(name => `-D${name}.encoding=${encoding}`), '-jar', file, ...args] });
    const mainClass = await Commands.jarMain(file);
    if (!mainClass) throw fail(`${path.basename(file)} names no main class in its manifest.`);
    if (!await finishEarlier(row, true)) return undefined;
    return session(row, values, { request: 'launch', mainClass, projectName: context.project?.name, classPaths: [file], modulePaths: [], javaExec: path.join(home, 'bin', java), args, vmArgs, env: values.env, cwd, rocketbrainBuild: 'none',
      [LAUNCH_OPTIONS]: { ...consoleOptions(values, cwd), jar: file }, sourcePaths: sources(context.project) });
  }
  const sources = project => (project?.sourceRoots ?? []).filter(item => !item.unavailable).map(item => item.path);
  // A session of the Java debugger that is no program of a project.
  async function session(row, values, configuration) {
    let found;
    const seen = vscode.debug.onDidStartDebugSession(item => { if (item.configuration?.[OWNER] === row.id) found ??= item; });
    try {
      const ok = await vscode.debug.startDebugging(folderOf(values.projectUri), { type: 'rocketbrain-java', name: row.name, [OWNER]: row.id, [WINDOW]: windowOptions(values, row.type), ...configuration }, { noDebug: false });
      if (!ok) throw fail(`${row.name} could not be started.`);
    } finally { seen.dispose(); }
    return { finished: found ? ending(found.id).finished : Promise.resolve(undefined) };
  }

  const testSettings = (row, values) => ({ name: row.name, owner: row.id, jvmArgs: Model.split(values.vmArgs), env: values.env, inheritEnv: values.parentEnv, workingDirectory: values.workingDirectory || undefined });
  async function tests(row, values, debug, covered) {
    const engineTests = testing();
    if (!engineTests?.snapshot || !engineTests.run) throw fail('The Java test engine is unavailable.');
    // One run of tests goes at a time. The one before it of this configuration ends, as with a program.
    const earlier = engineTests.testResults?.snapshot().sessions.find(item => item.state === 'running' && item.owner === row.id);
    if (earlier) { if (Boolean(earlier.debug) !== Boolean(debug) && !await mayEnd(row)) return undefined; await engineTests.stopRun(earlier.id); trusted(); }
    if (engineTests.snapshot().state !== 'ready') await engineTests.discover();
    trusted();
    const snapshot = engineTests.snapshot(), same = (uri, folder) => { try { return path.relative(fileURLToPath(uri), folder) === ''; } catch { return false; } };
    if (snapshot.state !== 'ready') throw fail('The tests of the project could not be read.');
    const projects = new Set(snapshot.projects.filter(item => item.framework === row.type && same(values.projectUri, item.workspace)).map(item => item.id));
    const matches = (snapshot.tests || []).filter(item => projects.has(item.projectId) && typeof item.nativeId === 'string' && (values.testKind === 'all' || values.testKind === 'package' && item.className?.startsWith(values.packageName + '.') ||
      values.testKind === 'class' && item.className === values.className || values.testKind === 'method' && item.className === values.className && item.methodName === values.methodName));
    const ids = new Set(matches.map(item => item.id)), targets = [...new Set(matches.filter(item => !ids.has(item.parentId)).map(item => item.nativeId))];
    if (!targets.length) throw fail('No tests were found.');
    const started = engineTests.run({ ...testSettings(row, values), includeIds: targets, debug, ...covered && { coverage: true, measures: measures(values) } });
    // The tests go on while the caller is told that they run.
    return { finished: started.then(result => (result?.projects ?? []).some(item => item.summary?.testsFailed || item.summary?.containersFailed) ? 1 : 0) };
  }
  function shell(row, values) {
    const line = Commands.shell(values), cwd = values.workingDirectory || store.root(), [shellPath, ...shellArgs] = line.args;
    if (!values.terminal) return runProcess(row, values, { ...line, cwd, encoding: consoleEncoding(vscode) });
    const text = values.scriptKind === 'text', terminal = vscode.window.createTerminal({ name: row.name, cwd, env: values.env, strictEnv: values.parentEnv === false, ...(!text && { shellPath, shellArgs }) });
    if (text) terminal.sendText(values.scriptText);
    if (values.activate) terminal.show(!values.focus);
    return { finished: new Promise(resolve => { const closed = vscode.window.onDidCloseTerminal(item => { if (item === terminal) { closed.dispose(); resolve(item.exitStatus?.code); } }); subscriptions.push(closed); }) };
  }

  // SQL on the target data sources; its lines go to the Run tool window like the output of a program.
  async function script(row, values) {
    const scripts = databaseScripts();
    if (!scripts) throw fail('The database tools have not started.');
    if (!await finishEarlier(row, false)) return undefined;
    return processes.run({ name: row.name, owner: row.id, folder: folderOf(), window: { ...windowOptions(values, row.type), icon: 'database' },
      task: ({ write, signal }) => scripts.run({ targets: values.targets, scriptMode: values.scriptMode, scriptText: values.scriptText, files: values.files, write, signal }) });
  }

  // Requests of a .http file; the window shows their answers in place of a console.
  async function http(row, values) {
    const client = requests(); if (!client) throw fail('The HTTP client has not started.');
    if (!await finishEarlier(row, false)) return undefined;
    const started = await client.open({ name: row.name, ...values });
    return started && processes.run({ name: row.name, owner: row.id, folder: folderOf(), window: { ...windowOptions(values, row.type), icon: 'http', httpRun: started.id }, task: ({ signal }) => started.task(signal) });
  }

  const contextOf = values => { const project = workbench.getSnapshot().projects.find(item => item.uri === values.projectUri); return { ...macroContext(vscode, { root: store.root(), project, jdk: values.jre }), project }; };
  /** What the tests of a configuration run with, for some of them that run again by themselves. Nothing when it is gone. */
  async function settingsOfTests(id) {
    trusted(); const row = await store.read(id); return row && ['junit', 'testng'].includes(row.type) ? testSettings(row, await expanded(row.values, contextOf(row.values))) : undefined;
  }
  async function launch(row, debug, trail, covered, quiet) {
    const { values } = row, context = contextOf(values), { project } = context;
    const trouble = Model.problem(row.type, row.name, values, { projects: store.projects(), configurations: store.list(), exists: fs.existsSync });
    if (trouble) throw fail(`${row.name}: ${trouble}`);
    if (debug && !['application', 'spring-boot', 'junit', 'testng', 'jar', 'remote', 'compound'].includes(row.type)) throw fail(`${row.name} runs, but cannot be debugged.`);
    if (covered && (!coverage() || !COVERED.includes(row.type))) throw fail(`${row.name} runs, but its coverage cannot be measured.`);
    const ready = await expanded(values, context);
    await vscode.workspace.saveAll?.(false);
    for (const step of values.steps) if (!await before(step, row, context, [...trail, row.id], quiet)) { output?.appendLine?.(`${row.name} was not started: the step before it did not succeed.`); return undefined; }
    trusted();
    if (row.type === 'application' || row.type === 'spring-boot') return program(row, ready, debug, context, covered);
    if (row.type === 'junit' || row.type === 'testng') return tests(row, ready, debug, covered);
    if (['maven', 'gradle', 'npm'].includes(row.type)) return runProcess(row, ready, command(row.type, ready));
    if (row.type === 'jar') return jar(row, ready, debug, context);
    if (row.type === 'shell') return shell(row, ready);
    if (row.type === 'database-script') return script(row, ready);
    if (row.type === 'http') return http(row, ready);
    if (row.type === 'remote') {
      if (!await finishEarlier(row, true)) return undefined;
      return session(row, ready, { request: 'attach', hostName: ready.host.trim(), port: Number(ready.port), projectName: project?.name, sourcePaths: project ? sources(project) : store.projects().flatMap(sources) });
    }
    const started = [];
    for (const id of values.configurations) { const next = await run(id, { debug, trail: [...trail, row.id], quiet }); if (next) started.push(next); }
    return started.length ? { finished: Promise.all(started.map(item => item.finished)).then(codes => codes.find(code => code) ?? 0) } : undefined;
  }
  /** Compiles what has changed, for tests without a configuration. False when the code has errors. */
  async function compile({ quiet = false } = {}) {
    trusted(); await engine.start();
    const work = stopped => build(engine, { mainClass: '', projectName: '', isFullBuild: false }, stopped);
    return engine.builds ? buildBefore(engine.builds, work, { isQuiet: quiet }) : [1, 'SUCCEED'].includes(await work());
  }
  // asked: the settings are not shown before the start. quiet: errors of the build before it open no window.
  async function run(id, { debug = false, coverage: covered = false, trail = [], asked = false, quiet = false } = {}) {
    trusted();
    if (trail.includes(id)) throw fail('A configuration cannot run itself.');
    const row = await store.read(id);
    if (!row) throw fail('This run configuration no longer exists.');
    if (COVERED.includes(row.type)) started(id, covered ? 'coverage' : debug);
    if (row.values.showSettings && !asked) { await vscode.commands.executeCommand('rocketbrain.desktop.runConfigurationsDialog', { selectedId: id, run: true, debug, ...covered && { coverage: true } }); return undefined; }
    // One made from its source and never changed starts the way it was made.
    if (row.temporary && temporaryStart && !temporaryStart.changed(id)) { const ok = await temporaryStart.start(id, covered ? 'coverage' : debug); return ok ? { configurationId: id, debug, finished: Promise.resolve(undefined) } : undefined; }
    const on = debug || row.type === 'remote';
    try { const started = await launch(row, on, trail, covered, quiet); return started && { configurationId: id, debug: on, state: 'running', ...started }; }
    catch (error) { if (error instanceof Cancelled) return undefined; throw error; }
  }
  return { run, compile, started, settingsOfTests, lastMode: id => lastModes.get(id), dispose() { for (const item of subscriptions) item.dispose(); } };
}

module.exports = { COVERED, createRunConfigurationRunner };
