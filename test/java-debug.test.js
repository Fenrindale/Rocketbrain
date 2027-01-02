'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { changeClasspath, registerJavaDebugger } = require('../src/java/debug');
const { independentJavaExecutable, resolveDebugBundles } = require('../src/java/debug-runtime');

function setup(trusted = true, port = 40001, more = {}, options) {
  const handlers = {}, calls = [], errors = []; const disposable = { dispose() {} };
  class Emitter { constructor() { this.listeners = new Set(); this.event = callback => { this.listeners.add(callback); return { dispose: () => this.listeners.delete(callback) }; }; } fire(value) { for (const callback of this.listeners) callback(value); } dispose() { this.listeners.clear(); } }
  const vscode = { workspace: { isTrusted: trusted, textDocuments: [] }, window: { showErrorMessage: message => errors.push(message) }, commands: { registerCommand: () => disposable }, debug: { registerDebugConfigurationProvider(type, provider) { handlers.provider = provider; return disposable; }, registerDebugAdapterDescriptorFactory(type, factory) { handlers.factory = factory; return disposable; }, onDidStartDebugSession: () => disposable, onDidTerminateDebugSession: () => disposable, stopDebugging: async () => {}, startDebugging: async (scope, configuration, options) => { calls.push({ scope, configuration, options }); return true; } }, EventEmitter: Emitter, DebugAdapterInlineImplementation: class { constructor(implementation) { this.implementation = implementation; } } };
  vscode.ThemeColor = class ThemeColor {};
  Object.assign(vscode.window, { visibleTextEditors: [], createTextEditorDecorationType: () => disposable, onDidChangeVisibleTextEditors: () => disposable });
  vscode.workspace.onDidChangeTextDocument = () => disposable;
  const api = { start: async () => calls.push('start'), getState: () => ({ debugBundlePath: '/independent/pinned.jar' }), executeWorkspaceCommand: async (command, ...args) => { calls.push({ command, args }); return command === 'vscode.java.startDebugSession' ? port : {}; }, ...more };
  const controller = registerJavaDebugger(vscode, api, { appendLine() {} }, undefined, undefined, options);
  return { ...handlers, controller, calls, errors };
}

test('Java debugger blocks untrusted attach and cancellation before engine execution', async () => {
  const restricted = setup(false);
  assert.equal(await restricted.provider.resolveDebugConfigurationWithSubstitutedVariables(undefined, { request: 'attach', port: 5005 }), undefined);
  assert.equal(restricted.calls.length, 0); assert.match(restricted.errors[0], /Trust this workspace/);
  await assert.rejects(() => restricted.factory.createDebugAdapterDescriptor(), /Trust/); restricted.controller.dispose();
  const cancelled = setup();
  assert.equal(await cancelled.provider.resolveDebugConfigurationWithSubstitutedVariables(undefined, { request: 'launch', mainClass: 'example.Main' }, { isCancellationRequested: true }), undefined);
  assert.equal(cancelled.calls.length, 0); cancelled.controller.dispose();
});

test('Stop in the Build window reaches the build before a debug session, but only where the engine part takes the token off again', async () => {
  for (const engineBuilds of [undefined, {}]) {
    const asked = [], token = { isCancellationRequested: false }, builds = { running: false, async run({ work }) { return { state: await work({ token, line() {} }) }; } };
    const { provider, controller } = setup(true, 1, { engineBuilds, builds, executeWorkspaceCommand: async (command, ...args) => { asked.push([command, ...args]); token.isCancellationRequested = true; return 1; } }, { desktop: true });
    assert.equal(await provider.resolveDebugConfigurationWithSubstitutedVariables(undefined, { request: 'launch', mainClass: 'demo.Main', projectName: 'demo' }), undefined);
    assert.deepEqual(asked, [['vscode.java.buildWorkspace', JSON.stringify({ mainClass: 'demo.Main', projectName: 'demo', isFullBuild: false }), ...engineBuilds ? [token] : []]]); controller.dispose();
  }
});

test('Attaching to an already running local JVM bypasses the editor save dialog and retains the reviewed identity', async () => {
  const restricted = setup(false);
  await assert.rejects(() => restricted.controller.processes.attach(870, { folder: {} }), /Trust this workspace/);
  assert.equal(restricted.calls.length, 0);
  restricted.controller.dispose();
  const { controller, calls } = setup();
  const folder = { name: 'spring-fixture' };
  const target = { pid: 870, startedAt: 1795610598078, hostName: '127.0.0.1', port: 50110 };
  assert.equal(await controller.processes.attach({ ...target, label: 'fixture.jar' }, { folder, projectName: 'fixture' }), true);
  const [{ configuration, options, scope }] = calls;
  assert.strictEqual(scope, folder);
  assert.deepEqual(options, { suppressSaveBeforeStart: true });
  assert.equal(configuration.request, 'attach');
  assert.equal(configuration.processId, target.pid);
  assert.equal(configuration.projectName, 'fixture');
  assert.deepEqual(configuration.__rocketbrainJavaProcessSelection, target);
  controller.dispose();
});

test('Java debugger validates attach ports and directly asks its own language engine for a loopback DAP port', async t => {
  const sockets = new Set(), server = net.createServer(socket => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(async () => { for (const socket of sockets) socket.destroy(); await new Promise(resolve => server.close(resolve)); });
  const { provider, factory, controller, calls, errors } = setup(true, server.address().port);
  assert.equal(await provider.resolveDebugConfigurationWithSubstitutedVariables(undefined, { request: 'attach', processId: 12, port: 5005 }), undefined);
  assert.match(errors.at(-1), /either a local process ID or a host and port/);
  assert.equal(await provider.resolveDebugConfigurationWithSubstitutedVariables(undefined, { request: 'attach', processId: 'x' }), undefined);
  assert.match(errors.at(-1), /positive local Java process ID/);
  assert.equal(await provider.resolveDebugConfigurationWithSubstitutedVariables(undefined, { request: 'attach', port: 70000 }), undefined); assert.match(errors.at(-1), /TCP port/); assert.equal(calls.length, 0);
  const resolved = await provider.resolveDebugConfigurationWithSubstitutedVariables(undefined, { request: 'attach', port: 5005, __rocketbrainVerifiedAttach: 'forged' });
  assert.equal(resolved.hostName, '127.0.0.1');
  assert.equal(resolved.__rocketbrainVerifiedAttach, undefined);
  const session = { id: 'unit', type: 'rocketbrain-java', configuration: resolved };
  const adapter = await factory.createDebugAdapterDescriptor(session); assert.ok(adapter.implementation); assert.equal(calls.at(-1).command, 'vscode.java.startDebugSession');
  adapter.implementation.send({ type:'response', command:'attach', success:true });
  assert.equal(controller.verifiedLocalPid(session), undefined, 'A manual host/port attach cannot claim an OS-verified PID');
  adapter.implementation.dispose();
  // The unit engine answers a build with nothing that says it went well.
  await assert.rejects(() => controller.hotCodeReplace(), /build failed/); await assert.rejects(() => controller.hotCodeReplace('another'), /Debug a Java program/);
  controller.dispose(); await assert.rejects(() => factory.createDebugAdapterDescriptor(), /disposed/);
});

test('Java application launch rejects embedded JBR and the original unpatched debug JAR', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-java-debug-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const bin = path.join(dir, 'bin'); fs.mkdirSync(bin); const java = path.join(bin, process.platform === 'win32' ? 'java.exe' : 'java'); fs.writeFileSync(java, 'fixture');
  fs.writeFileSync(path.join(dir, 'release'), 'JAVA_VERSION="21.0.1"\nIMPLEMENTOR="JetBrains s.r.o."\n'); assert.throws(() => independentJavaExecutable(java), /JetBrains Runtime/);
  fs.writeFileSync(path.join(dir, 'release'), 'JAVA_VERSION="21.0.1"\nIMPLEMENTOR="Eclipse Adoptium"\n'); assert.equal(independentJavaExecutable(java), fs.realpathSync(java));
  const jar = path.join(dir, 'unpatched.jar'); fs.writeFileSync(jar, 'Original or unverified bundle'); assert.throws(() => resolveDebugBundles(jar), /loopback-only build/);
});

test('a run configuration changes the classpath of its launch', () => {
  const entry = name => path.resolve('lib', name), config = { mainClass: 'shop/demo.App', modulePaths: [entry('shop')], classPaths: [entry('a.jar'), entry('b.jar')],
    rocketbrainClasspath: { changes: [{ path: entry('b.jar'), exclude: true }, { path: entry('c.jar') }, { path: entry('a.jar') }], noModulePath: true } };
  changeClasspath(config);
  assert.deepEqual([config.mainClass, config.modulePaths, config.classPaths], ['demo.App', [], [entry('shop'), entry('a.jar'), entry('c.jar')]]);
  const plain = { mainClass: 'demo.App', modulePaths: [], classPaths: [entry('a.jar')] };
  changeClasspath(plain);
  assert.deepEqual(plain, { mainClass: 'demo.App', modulePaths: [], classPaths: [entry('a.jar')] });
});
