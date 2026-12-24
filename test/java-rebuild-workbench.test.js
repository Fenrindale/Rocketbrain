'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { execute } = require('../src/java/testing/provision');
const { buildFingerprint } = require('../src/java/workbench-model');
const { BuildTasks, nativeTaskRunner } = require('../src/java/workbench-tasks');
const { seedMavenBuild, seedStaleBuildOutput, assertMavenRebuildOutputs } = require('./desktop-native-java-build-018.cjs');
const { fixture } = require('./java-workbench-fixture');

function taskHost(launch) {
  const processEnd = new Set();
  const taskEnd = new Set();
  const register = collection => listener => {
    collection.add(listener);
    return { dispose: () => collection.delete(listener) };
  };
  const processes = [];
  function finish(execution, exitCode) {
    for (const listener of processEnd) listener({ execution, exitCode });
    for (const listener of taskEnd) listener({ execution });
  }
  const vscode = {
    workspace: { isTrusted: true, getWorkspaceFolder: () => ({}) },
    Uri: { parse: value => value },
    TaskRevealKind: { Always: 1 },
    TaskPanelKind: { Shared: 1, Dedicated: 2 },
    Task: class {
      constructor(definition, scope, name, source, execution) {
        Object.assign(this, { definition, scope, name, source, execution });
      }
    },
    ProcessExecution: class {
      constructor(command, args, options) {
        Object.assign(this, { command, args, options });
      }
    },
    tasks: {
      onDidEndTaskProcess: register(processEnd),
      onDidEndTask: register(taskEnd),
      async executeTask(task) {
        const controller = new AbortController();
        const execution = { task, terminate: () => controller.abort() };
        processes.push(execution);
        if (launch) {
          void launch(task.execution, controller.signal)
            .then(result => finish(execution, result.code), () => finish(execution, 1));
        }
        return execution;
      }
    }
  };
  return { vscode, processes, finish };
}

function workbenchProject(root, javaHome) {
  return {
    id: 'owned-maven', name: path.basename(root), root, uri: pathToFileURL(root).href, tool: 'maven',
    jdk: javaHome, buildFingerprint: buildFingerprint(root)
  };
}

test('Maven rebuild waits for the exact earlier task exit even after its build artifacts exist', async t => {
  const f = fixture(t);
  const host = taskHost();
  const tasks = new BuildTasks({
    runner: nativeTaskRunner(host.vscode), storagePath: f.root,
    tools: () => ({ javaHome: f.javaHome, mavenHome: f.mavenHome })
  });
  t.after(() => tasks.dispose());
  const project = workbenchProject(f.root, f.javaHome);
  const options = { allowProjectExecution: true };
  const available = await tasks.discover(project,options);
  const compiling = tasks.run(project,available.find(task => task.name==='compile').id,options);
  const compile = host.processes[0];
  const artifact = seedStaleBuildOutput(f.root);
  assert.ok(fs.existsSync(artifact));
  assert.equal(tasks.running,true);
  await assert.rejects(tasks.rebuild(project,options),/already running/);
  host.finish({ task: { definition: { id: 'different-native-task' } } },0);
  assert.equal(tasks.running,true);
  assert.equal(host.processes.length,1);
  host.finish(compile,0);
  assert.equal((await compiling).state,'succeeded');
  assert.equal(tasks.running,false);

  const rebuilding = tasks.rebuild(project,options);
  const rebuild = host.processes[1];
  assert.notEqual(rebuild.task.definition.id,compile.task.definition.id);
  assert.deepEqual(rebuild.task.execution.args.slice(-2),['clean','test-compile']);
  host.finish(compile,0);
  assert.equal(tasks.running,true);
  host.finish(rebuild,0);
  assert.deepEqual(await rebuilding.then(({ task, state, exitCode }) => ({ task, state, exitCode })),
    { task: 'clean test-compile', state: 'succeeded', exitCode: 0 });
});

const tools = {
  javaHome: process.env.RB_DESKTOP_JAVA_HOME, mavenHome: process.env.RB_DESKTOP_MAVEN_HOME,
  cache: process.env.RB_DESKTOP_MAVEN_CACHE
};

test('a real offline Maven clean and test-compile through the workbench clears stale output and builds both source sets', {
  skip: !Object.values(tools).every(Boolean) && 'Configure the independent Java and Maven runtimes and an owned offline Maven cache.',
  timeout: 90000
}, async t => {
  const parent = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent,'rb-i004-build-'));
  const projectRoot = path.join(root,'maven');
  t.after(() => {
    const actual = fs.realpathSync(root);
    assert.equal(path.dirname(actual),parent);
    assert.match(path.basename(actual),/^rb-i004-build-[a-z0-9]+$/i);
    fs.rmSync(actual,{ recursive:true, force:true, maxRetries:6, retryDelay:200 });
  });
  fs.cpSync(path.join(__dirname,'fixtures','java','maven'),projectRoot,{recursive:true,errorOnExist:true});
  seedMavenBuild(projectRoot,tools.mavenHome,tools.cache);
  const stale = seedStaleBuildOutput(projectRoot);
  const project = workbenchProject(projectRoot,tools.javaHome);
  let output;
  const host = taskHost(async (process,signal) => {
    const result = await execute(process.command,process.args,{
      cwd:process.options.cwd,env:process.options.env,cancellation:signal,timeoutMs:55000
    });
    output = result.output;
    return result;
  });
  const tasks = new BuildTasks({runner:nativeTaskRunner(host.vscode),storagePath:root,tools:() => tools});
  t.after(() => tasks.dispose());
  const options = {allowProjectExecution:true};
  await tasks.discover(project,options);
  const result = await tasks.rebuild(project,options);
  assert.equal(result.state,'succeeded',output?.slice(-5000));
  assert.equal(result.task,'clean test-compile');
  assert.equal(host.processes.length,1);
  assert.match(output,/clean:[\d.]+:clean/u);
  assert.match(output,/\btestCompile\b/u);
  await assertMavenRebuildOutputs(projectRoot,stale);
});
