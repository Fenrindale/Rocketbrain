'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { pathToFileURL } = require('node:url');
const { JavaDebugAdapter } = require('../src/java/debug-adapter');
const { REQUEST } = require('../src/java/debug-console');
const { plainConsoleText } = require('../src/java/debug-process');
const { DEBUG_WINDOW_BUILDS, resolveDebugBundle } = require('../src/java/debug-runtime');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { StdioLsp, until } = require('./helpers/stdio-lsp');

const runtimeConfig = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const WINDOW = 'rocketbrain/debugWindow';
const lines = [
  'package fixture;',
  'public class WindowFixture {',
  '    static int total = 7;',
  '    private final String name;',
  '    WindowFixture(String name) { this.name = name; }',
  '    int add(int first, long second) {',
  '        int sum = first; // ADD',
  '        sum += second;',
  '        return sum;',
  '    }',
  '    void check() {',
  '        total++; // CHECK',
  '    }',
  '    public static void main(String[] args) throws Exception {',
  '        WindowFixture one = new WindowFixture("one");',
  '        System.out.println("sum " + one.add(1, 2L));',
  '        try { one.check(); } catch (IllegalStateException error) { System.out.println("caught " + error.getMessage()); }',
  '        System.err.println("한글 " + System.in.read());',
  '        Runtime.getRuntime().addShutdownHook(new Thread(() -> System.out.println("closed")));',
  '        System.out.println("waiting");',
  '        Thread.interrupted(); // set by the thrown exception',
  '        Thread.sleep(600_000);',
  '    }',
  '}'
];
const line = mark => lines.findIndex(text => text.includes('// ' + mark)) + 1;

// The client side of the adapter, as the editor uses it.
class Client {
  constructor(port) {
    const events = new EventEmitter(), vscode = { EventEmitter: class { constructor() { this.event = callback => { events.on('message', callback); return { dispose() {} }; }; } fire(value) { events.emit('message', value); } dispose() {} } };
    this.adapter = new JavaDebugAdapter(vscode, port, () => {}, undefined, () => {}, undefined, undefined, undefined, () => {}, 'UTF-8');
    this.messages = []; this.sequence = 0;
    this.adapter.onDidSendMessage(message => this.messages.push(message));
  }
  async request(command, args = {}) {
    const seq = ++this.sequence;
    this.adapter.handleMessage({ type: 'request', seq, command, arguments: args });
    const answer = await until(() => this.messages.find(message => message.type === 'response' && message.request_seq === seq), 60000);
    if (!answer.success) throw Error(answer.message || answer.body?.error?.format);
    return answer.body;
  }
  event(name, after = 0) { return until(() => this.messages.slice(after).find(message => message.event === name)?.body, 60000); }
  text(category) { return plainConsoleText(this.messages.filter(message => message.event === 'output' && (!category || message.body.category === category)).map(message => message.body.output).join('')).replaceAll('\r\n', '\n'); }
}

test('a debugged program tells its threads, dump and frames, returns early, throws and ends softly', { skip: !runtimeConfig, timeout: 300000 }, async t => {
  const { javaHome, serverPath, debugBundlePath } = JSON.parse(await fs.readFile(runtimeConfig, 'utf8'));
  if (!DEBUG_WINDOW_BUILDS.includes(resolveDebugBundle(debugBundlePath, serverPath)?.build)) return t.skip('The Java debugger of this engine does not answer the Debug window.');
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rb-java-debug-window-')), project = path.join(root, 'project');
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }));
  const file = path.join(project, 'src', 'main', 'java', 'fixture', 'WindowFixture.java'), rootUri = pathToFileURL(project).href;
  await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, lines.join('\n'));
  await fs.copyFile(path.join(__dirname, 'fixtures', 'java', 'debugger', 'pom.xml'), path.join(project, 'pom.xml'));
  const settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]);
  const launch = resolveLaunch({ javaHome, serverPath, debugBundlePath, storagePath: path.join(root, 'jdt') }), lsp = new StdioLsp(launch), mainClass = 'fixture.WindowFixture';
  const command = (name, ...args) => lsp.request('workspace/executeCommand', { command: name, arguments: args }), clients = [];
  try {
    await lsp.request('initialize', { processId: process.pid, rootUri, workspaceFolders: [{ uri: rootUri, name: 'debug-window' }], capabilities: { workspace: { configuration: true } },
      initializationOptions: { bundles: launch.bundles, workspaceFolders: [rootUri], settings } }, 75000);
    lsp.notify('initialized', {}); lsp.notify('workspace/didChangeConfiguration', { settings });
    const { projectName } = await until(async () => (await command('vscode.java.resolveMainClass', rootUri))?.find(item => item.mainClass === mainClass), 65000);
    await command('vscode.java.buildWorkspace', JSON.stringify({ mainClass, projectName, isFullBuild: false }));
    const [modulePaths, classPaths] = await command('vscode.java.resolveClasspath', mainClass, projectName), javaExec = await command('vscode.java.resolveJavaExecutable', mainClass, projectName);
    const start = async noDebug => {
      const client = new Client(await command('vscode.java.startDebugSession')); clients.push(client);
      await client.request('initialize', { adapterID: 'rocketbrain-java', clientID: 'window', linesStartAt1: true, columnsStartAt1: true, pathFormat: 'path', supportsRunInTerminalRequest: true });
      const charset = ['stdout', 'stderr', 'stdin'].map(name => `-D${name}.encoding=UTF-8`).join(' ');
      const started = client.request('launch', { type: 'rocketbrain-java', name: 'window', request: 'launch', noDebug, mainClass, projectName, modulePaths, classPaths, javaExec, cwd: project, vmArgs: charset, console: 'integratedTerminal', sourcePaths: [] });
      started.catch(() => {});
      if (!noDebug) {
        await client.event('initialized');
        await client.request('setBreakpoints', { source: { name: path.basename(file), path: file }, breakpoints: [{ line: line('ADD') }, { line: line('CHECK') }] });
        await client.request('configurationDone');
      }
      await started; return client;
    };
    const client = await start(false);
    const stopped = await client.event('stopped');
    const top = async threadId => (await client.request('stackTrace', { threadId, startFrame: 0, levels: 20 })).stackFrames;
    const frames = await top(stopped.threadId);
    assert.equal(frames.length, 2); assert.equal(frames[0].line, line('ADD'));

    const { threads } = await client.request(WINDOW, { action: 'threads' }), main = threads.find(thread => thread.id === stopped.threadId);
    assert.deepEqual(main, { id: stopped.threadId, name: 'main', group: 'main', state: 'RUNNING', daemon: false });
    assert.equal(threads.find(thread => thread.name === 'Finalizer')?.daemon, true);
    const { threads: dump } = await client.request(WINDOW, { action: 'dump' }), { priority, number, frames: stack } = dump.find(thread => thread.name === 'main');
    assert.equal(priority, 5); assert.ok(number > 0);
    assert.deepEqual(stack.map(({ type, method, line, file, native }) => ({ type, method, line, file, native })), [
      { type: mainClass, method: 'add', line: line('ADD'), file: 'WindowFixture.java', native: false }, { type: mainClass, method: 'main', line: 16, file: 'WindowFixture.java', native: false }]);
    assert.ok(dump.find(thread => thread.name === 'Reference Handler').frames.length, 'the dump reads what was running');
    const inner = await client.request(WINDOW, { action: 'frame', frameId: frames[0].id }), outer = await client.request(WINDOW, { action: 'frame', frameId: frames[1].id });
    assert.deepEqual({ ...inner, fields: inner.fields.map(field => field.name) }, { type: mainClass, method: 'add', static: false, returns: 'int', depth: 0, last: false, canReturn: true,
      parameters: ['first', 'second'], first: 7, end: 9, fields: ['total', 'name'] });
    assert.equal(outer.static, true); assert.equal(outer.last, true); assert.equal(outer.canReturn, false);

    await assert.rejects(client.request(WINDOW, { action: 'forceReturn', frameId: frames[0].id, expression: '"text"' }), /The method returns int/u);
    await assert.rejects(client.request(WINDOW, { action: 'forceReturn', frameId: frames[1].id, expression: '1' }), /top of the stack/u);
    const again = await top(stopped.threadId);
    await client.request(WINDOW, { action: 'forceReturn', frameId: again[0].id, expression: 'first + 40' });
    let seen = client.messages.length;
    await client.request('next', { threadId: stopped.threadId }); await client.event('stopped', seen);
    seen = client.messages.length;
    await client.request('continue', { threadId: stopped.threadId });
    const second = await client.event('stopped', seen), [checked] = await top(second.threadId);
    assert.equal(client.text('stdout'), 'sum 41\n'); assert.equal(checked.line, line('CHECK'));
    await assert.rejects(client.request(WINDOW, { action: 'throw', frameId: checked.id, expression: 'total' }), /does not give an exception/u);
    const [retry] = await top(second.threadId);
    await client.request(WINDOW, { action: 'throw', frameId: retry.id, expression: 'new IllegalStateException("on purpose")' });
    await client.request('continue', { threadId: second.threadId });
    await until(() => client.text('stdout').includes('caught on purpose'), 20000);
    await client.request(REQUEST, { action: 'input', text: 'A\n' });
    await until(() => client.text('stdout').includes('waiting'), 20000);
    await until(() => client.text('stderr').includes('한글 65'), 20000);
    assert.match(await client.request(REQUEST, { action: 'dump' }).then(body => body.text), /"main" #\d+/u);
    await client.request(REQUEST, { action: 'stop' });
    await client.event('terminated');
    const console = client.text('console');
    assert.match(console, /^"?[^\n]*java(?:\.exe)?"? .*-agentlib:jdwp=[^\n]*fixture\.WindowFixture\nConnected to the target VM, address: '127\.0\.0\.1:\d+', transport: 'socket'\nDisconnected from [^\n]+\n\nProcess finished with exit code \d+\n$/u);
    t.diagnostic(`${JSON.stringify(client.text().split('\n').slice(1))}`);

    const run = await start(true);
    await until(() => run.text('stdout').includes('caught') || run.text('stdout').includes('sum 3'), 20000);
    await run.request(REQUEST, { action: 'input', text: 'B\n' });
    await until(() => run.text('stdout').includes('waiting'), 20000);
    await run.request('disconnect', { terminateDebuggee: true });
    assert.match(run.text('console'), /fixture\.WindowFixture\n\nProcess finished with exit code \d+\n$/u);
    assert.doesNotMatch(run.text('console'), /target VM|jdwp/u);
  } finally {
    for (const client of clients) client.adapter.dispose();
    await lsp.close();
  }
});
