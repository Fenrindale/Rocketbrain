'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { pathToFileURL } = require('node:url');
const { patchDebugEditorActions } = require('../desktop/java-debug-shortcuts.cjs');
const { JavaDebugAdapter } = require('../src/java/debug-adapter');
const { TemporarySourceBreakpoints, TEMPORARY_BREAKPOINT_REQUEST } = require('../src/java/debug-temporary-breakpoints');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { StdioLsp, until } = require('./helpers/stdio-lsp');

test('native Edit Breakpoint narrows closest-column selection to the active source and falls back to the list', async () => {
  const original = `async (o, e) => {
    const n = o.model, i = e.getPosition();
    let r=n.getBreakpoints({lineNumber:i.lineNumber});if(r.length===0)return;
    const distances = r.map(item => Math.abs(item.column - i.column));
    const nearest = r[distances.indexOf(Math.min(...distances))];
    e.open(nearest.lineNumber, nearest.column);
  }`;
  const active = { uri: 'file:///project/Caller.java' };
  const points = [
    { uri: 'file:///other/Caller.java', lineNumber: 12, column: 5 },
    { uri: active.uri, lineNumber: 12, column: 3 },
    { uri: active.uri, lineNumber: 12, column: 8 }
  ];
  const opened = [];
  const editor = { getModel: () => active, getPosition: () => ({ lineNumber: 12, column: 5 }), open: (...args) => opened.push(args) };
  const service = { model: { getBreakpoints: selector => points.filter(item => item.uri === selector.uri && item.lineNumber === selector.lineNumber) },
    get: key => { assert.equal(key, 'commandService'); return { executeCommand: name => opened.push(name) }; } };
  const patched = vm.runInNewContext(patchDebugEditorActions(original, true), { ye: 'commandService' });
  await patched(service, editor);
  assert.deepEqual(opened, [[12, 3]]);
  active.uri = 'file:///new/Caller.java';
  await patched(service, editor);
  assert.deepEqual(opened.at(-1), 'workbench.debug.action.focusBreakpointsView');
});

function fixtureTransport() {
  const written = [], published = [];
  let seq = 0;
  const adapter = new TemporarySourceBreakpoints({
    write: value => written.push(value), publish: value => published.push(value), onChange() {}
  });
  adapter.transform({ type: 'response', command: 'configurationDone', success: true });
  const request = (command, arguments_) => adapter.request({ type: 'request', seq: ++seq, command, arguments: arguments_ });
  const reply = (message, id = 100) => adapter.transform({
    type: 'response', command: 'setBreakpoints', request_seq: message.seq, success: true,
    body: { breakpoints: message.arguments.breakpoints.map((item, index) => ({ id: id + index, line: item.line, verified: true })) }
  });
  return { adapter, written, published, request, reply, last: () => written.at(-1) };
}

test('the one-shot request is isolated to one adapter and source updates keep native conditions and order', async () => {
  const source = { name: 'Same.java', path: path.resolve('project-a/Same.java') };
  const first = fixtureTransport(), second = fixtureTransport();
  const normal = { line: 9, condition: 'true', logMessage: 'message' };
  for (const session of [first, second]) {
    session.request('setBreakpoints', { source, breakpoints: [normal] });
    assert.deepEqual(session.reply(session.last()).body.breakpoints.map(item => item.line), [9]);
  }
  first.request(TEMPORARY_BREAKPOINT_REQUEST, { source, line: 14 });
  assert.deepEqual(first.last().arguments.breakpoints, [normal, { line: 14, hitCondition: '1' }]);
  first.request('setBreakpoints', { source, breakpoints: [{ ...normal, condition: 'false' }, { line: 20, hitCondition: '5' }] });
  assert.equal(first.written.length, 2, 'Do not deliver a concurrent same-source replacement before the prior one completes.');
  assert.equal(first.reply(first.last()).body.armed, true);
  const nativeReply = first.reply(first.last());
  assert.deepEqual(nativeReply.body.breakpoints.map(item => item.line), [9, 20]);
  assert.deepEqual(first.last().arguments.breakpoints.slice(0, 2), [{ ...normal, condition: 'false' }, { line: 20, hitCondition: '5' }]);
  assert.deepEqual(second.last().arguments.breakpoints, [normal]);
  assert.deepEqual(second.adapter.entries(), []);

  const calls = [];
  const stop = { reason: 'breakpoint', threadId: 1 };
  await first.adapter.stopped(stop, { current: () => true, request: async (command, args) => {
    calls.push([command, args]);
    return { stackFrames: [{ line: 14, source: { path: path.resolve('project-b/Same.java') } }] };
  } });
  assert.deepEqual(calls.map(item => item[0]), ['stackTrace']);
  assert.equal(first.adapter.entries().length, 1, 'An identical filename and line in another source does not consume the one-shot.');
  await first.adapter.stopped(stop, { current: () => true, request: async (command, args) => {
    if (command === 'stackTrace') return { stackFrames: [{ line: 14, source }] };
    first.request(command, args);
    assert.deepEqual(first.last().arguments.breakpoints.map(item => item.line), [9, 20]);
    return first.reply(first.last()).body;
  } });
  assert.deepEqual(first.adapter.entries(), []);
  assert.deepEqual(second.last().arguments.breakpoints, [normal]);
});

test('the one-shot respects a regular breakpoint at the same line and a user edit supersedes it', () => {
  const source = { path: path.resolve('Main.java') };
  const session = fixtureTransport();
  session.request('setBreakpoints', { source, breakpoints: [{ line: 4, column: 15 }] });
  session.reply(session.last());
  session.request(TEMPORARY_BREAKPOINT_REQUEST, { source, line: 4 });
  assert.match(session.published.at(-1).message, /normal breakpoint/);
  assert.equal(session.written.length, 1);
  session.request(TEMPORARY_BREAKPOINT_REQUEST, { source, line: 8 });
  session.reply(session.last());
  assert.equal(session.adapter.entries().length, 1);
  session.request('setBreakpoints', { source, breakpoints: [{ line: 4, column: 15 }, { line: 8, condition: 'true' }] });
  assert.deepEqual(session.last().arguments.breakpoints, [{ line: 4, column: 15 }, { line: 8, condition: 'true' }]);
  session.reply(session.last());
  assert.deepEqual(session.adapter.entries(), []);
});

class AdapterClient {
  constructor(port) {
    this.events = [];
    this.pending = new Map();
    this.seq = 0;
    const vscode = { EventEmitter: class {
      constructor() { this.host = new EventEmitter(); }
      event = listener => { this.host.on('value', listener); };
      fire(value) { this.host.emit('value', value); }
      dispose() { this.host.removeAllListeners(); }
    } };
    this.adapter = new JavaDebugAdapter(vscode, port);
    this.adapter.onDidSendMessage(message => {
      if (message.type === 'event') this.events.push(message);
      const pending = message.type === 'response' && this.pending.get(message.request_seq);
      if (pending) {
        this.pending.delete(message.request_seq);
        clearTimeout(pending.timer);
        if (message.success) pending.resolve(message.body);
        else pending.reject(Error(`${message.command}: ${message.message}`));
      }
    });
  }
  request(command, arguments_ = {}, timeout = 15000) {
    const seq = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(seq); reject(Error('DAP timeout: ' + command)); }, timeout);
      this.pending.set(seq, { resolve, reject, timer });
      this.adapter.handleMessage({ type: 'request', seq, command, arguments: arguments_ });
    });
  }
  async event(event, after = 0) {
    const expiry = Date.now() + 20000;
    while (Date.now() < expiry) {
      const match = this.events.slice(after).find(item => item.event === event);
      if (match) return match.body;
      await delay(35);
    }
    throw Error(`No ${event} event: ${JSON.stringify(this.events.slice(-4))}`);
  }
  async close() {
    try { await this.request('disconnect', { terminateDebuggee: true }, 2000); } catch {}
    this.adapter.dispose();
  }
}

const runtimeConfig = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
test('two real Java VMs keep independent one-shot and permanent breakpoint requests', {
  skip: !runtimeConfig && 'Provision the independent Java runtime.',
  timeout: 155000
}, async t => {
  const { javaHome, serverPath, debugBundlePath } = JSON.parse(await fs.readFile(runtimeConfig, 'utf8'));
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rb-java-one-shot-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'project');
  const directory = path.join(project, 'src/main/java/fixture');
  const file = path.join(directory, 'TemporaryLineProbe.java');
  const source = { name: path.basename(file), path: file };
  const text = [
    'package fixture;',
    'public class TemporaryLineProbe {',
    '    public static void main(String[] args) {',
    '        int total = 0;',
    '        for (int i = 0; i < 3; i++) {',
    '            total += i;',
    '        }',
    '        System.out.println(total);',
    '    }',
    '}',
    ''
  ].join('\n');
  await fs.mkdir(directory, { recursive: true });
  await fs.copyFile(path.join(__dirname, 'fixtures/java/maven/pom.xml'), path.join(project, 'pom.xml'));
  await fs.writeFile(file, text);
  const rootUri = pathToFileURL(project).href, uri = pathToFileURL(file).href;
  const settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]);
  const lsp = new StdioLsp(resolveLaunch({ javaHome, serverPath, debugBundlePath, storagePath: path.join(root, 'jdt') }));
  const clients = [];
  try {
    await lsp.request('initialize', { processId: process.pid, rootUri, workspaceFolders: [{ uri: rootUri, name: 'temporary-fixture' }],
      capabilities: { workspace: { configuration: true } }, initializationOptions: { bundles: [debugBundlePath], workspaceFolders: [rootUri], settings }
    });
    lsp.notify('initialized', {});
    lsp.notify('workspace/didChangeConfiguration', { settings });
    lsp.notify('textDocument/didOpen', { textDocument: { uri, text, languageId: 'java', version: 1 } });
    const command = (name, ...args) => lsp.request('workspace/executeCommand', { command: name, arguments: args });
    const mainClass = 'fixture.TemporaryLineProbe';
    const { projectName } = await until(async () => (await command('vscode.java.resolveMainClass', rootUri))?.find(item => item.mainClass === mainClass), 65000);
    const result = await command('vscode.java.buildWorkspace', JSON.stringify({ mainClass, projectName, isFullBuild: false }));
    assert.ok(result === 1 || result === 'SUCCEED');
    const [modulePaths, classPaths] = await command('vscode.java.resolveClasspath', mainClass, projectName);
    const javaExec = await command('vscode.java.resolveJavaExecutable', mainClass, projectName);
    const frame = async (client, stop) => (await client.request('stackTrace', { threadId: stop.threadId, startFrame: 0, levels: 1 })).stackFrames[0];
    for (const name of ['one-shot owner', 'second session']) {
      const client = new AdapterClient(await command('vscode.java.startDebugSession'));
      clients.push(client);
      await client.request('initialize', { adapterID: 'rocketbrain-java', clientID: 'temporary-breakpoint-tests',
        linesStartAt1: true, columnsStartAt1: true, pathFormat: 'path', supportsRunInTerminalRequest: false });
      const launch = client.request('launch', { name, type: 'rocketbrain-java', mainClass, projectName, modulePaths, classPaths, javaExec,
        cwd: project, console: 'internalConsole', sourcePaths: [] });
      launch.catch(() => {});
      await client.event('initialized');
      await client.request('setBreakpoints', { source, breakpoints: [{ line: 4 }, { line: 8 }] });
      await client.request('configurationDone');
      await launch;
      client.stop = await client.event('stopped');
      assert.equal((await frame(client, client.stop)).line, 4);
    }
    const [owner, other] = clients;
    assert.equal((await owner.request(TEMPORARY_BREAKPOINT_REQUEST, { source, line: 6 })).armed, true);
    const resume = async client => {
      const after = client.events.length;
      await client.request('continue', { threadId: client.stop.threadId });
      client.stop = await client.event('stopped', after);
      return frame(client, client.stop);
    };
    assert.equal((await resume(other)).line, 8, 'Unrelated JVM keeps the permanent breakpoint and skips the one-shot line.');
    assert.equal((await resume(owner)).line, 6);
    await owner.adapter.temporaryBreakpoints.stopped(owner.stop, {
      current: () => true,
      request: (...args) => owner.request(...args)
    });
    assert.deepEqual(owner.adapter.temporaryBreakpoints.entries(), []);
    assert.equal((await resume(owner)).line, 8, 'The next loop iterations pass while the original permanent breakpoint is preserved.');
  } finally {
    for (const client of clients) await client.close();
    await lsp.close();
  }
});
