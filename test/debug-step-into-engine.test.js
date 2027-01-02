'use strict';

// Step Into, the classes of a running program and its sudden end with the real Java engine (src/java/debug-step-into.js, debug-step.js,
// hot-swap.js, docs/desktop-05960-debugger-settings.md).

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { pathToFileURL } = require('node:url');
const { JavaDebugAdapter } = require('../src/java/debug-adapter');
const { REQUEST } = require('../src/java/debug-console');
const { debugSettings } = require('../src/java/debug-exceptions');
const { plainConsoleText } = require('../src/java/debug-process');
const { createSmartStep, mergeStepFilters } = require('../src/java/debug-step');
const { DEBUG_WINDOW_BUILDS, resolveDebugBundle } = require('../src/java/debug-runtime');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { StdioLsp, until } = require('./helpers/stdio-lsp');

const runtimeConfig = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG, mainClass = 'fixture.StepFixture';
const lines = `package fixture;
public class StepFixture {
    static class Shelf {
        private final String name = "oak";
        String getName() { return name; }
    }
    static class Own extends ClassLoader {
        @Override
        protected Class<?> findClass(String name) {
            return StepFixture.class;
        }
        Class<?> find() { return findClass("x"); }
    }
    static String join(String one, String two) {
        return one + two; // JOIN
    }
    static int total(int base) {
        return base + 2; // TOTAL
    }
    static String word() {
        return "one"; // WORD
    }
    public static void main(String[] args) throws Exception {
        Shelf shelf = new Shelf();
        Own own = new Own();
        int base = 3;
        String text = join(shelf.getName(), String.valueOf(total(base))); // LINE
        Class<?> found = own.findClass(text); // LOADER
        Runtime.getRuntime().addShutdownHook(new Thread(() -> System.out.println("closed"))); // AFTER
        System.out.println("ready " + text + found.getSimpleName());
        while (word().equals("one")) Thread.sleep(50);
        System.out.println("now " + word());
        Thread.sleep(600_000);
    }
}`.split('\n'), line = mark => lines.findIndex(text => text.includes('// ' + mark)) + 1;

// The client side of the adapter, as the editor uses it, with the smart step of the extension at its side.
class Client {
  constructor(port, wants) {
    const events = new EventEmitter(), vscode = { EventEmitter: class { constructor() { this.event = callback => { events.on('message', callback); return { dispose() {} }; }; } fire(value) { events.emit('message', value); } dispose() {} } };
    this.messages = []; this.sequence = 0; this.state = { state: 'stopped', stopVersion: 0, capabilities: { supportsStepInTargetsRequest: true } }; this.chosen = [];
    this.session = { type: 'rocketbrain-java', id: 'mine', customRequest: (command, args) => this.request(command, args) };
    this.steps = createSmartStep({ debug: { activeDebugSession: this.session }, Uri: { file: name => pathToFileURL(name) }, commands: { executeCommand: async (command, { targets }) => { this.offered = targets; const label = this.chosen.shift(); return { id: targets.find(target => target.label === label)?.id }; } } }, { getState: () => this.state, ensureTrusted() {}, desktop: true });
    this.adapter = new JavaDebugAdapter(vscode, port, message => this.observe(message), undefined, () => {}, undefined, undefined, undefined, () => {}, 'UTF-8', undefined, undefined, undefined, () => wants.stepping, () => wants.kills);
    this.adapter.onDidSendMessage(message => this.messages.push(message));
  }
  observe(message) { this.steps.watch(this.session, message); if (message.event === 'stopped') { this.state.threadId = message.body.threadId; this.state.stopVersion++; } }
  async request(command, args = {}) {
    const seq = ++this.sequence; this.adapter.handleMessage({ type: 'request', seq, command, arguments: args });
    const answer = await until(() => this.messages.find(message => message.type === 'response' && message.request_seq === seq), 60000); if (!answer.success) throw Error(answer.message || answer.body?.error?.format); return answer.body;
  }
  event(name, after = 0) { return until(() => this.messages.slice(after).find(message => message.event === name)?.body, 60000); }
  async top() { return (await this.request('stackTrace', { threadId: this.state.threadId, startFrame: 0, levels: 20 })).stackFrames[0]; }
  /** Where the program stands after something that lets it go on. */
  async after(act) { const seen = this.messages.length; await act(); await this.event('stopped', seen); const { name, line } = await this.top(); return [name.split('.').at(-1), line]; }
  step(command) { return this.after(() => this.request(command, { threadId: this.state.threadId })); }
  text() { return plainConsoleText(this.messages.filter(message => message.event === 'output' && message.body.category === 'stdout').map(message => message.body.output).join('')).replaceAll('\r\n', '\n'); }
}

test('steps go past getters and class loaders, chosen calls are not offered again, and a running program gets new classes', { skip: !runtimeConfig, timeout: 300000 }, async t => {
  const { javaHome, serverPath, debugBundlePath } = JSON.parse(await fs.readFile(runtimeConfig, 'utf8'));
  if (!DEBUG_WINDOW_BUILDS.includes(resolveDebugBundle(debugBundlePath, serverPath)?.build)) return t.skip('The Java debugger of this engine does not end programs.');
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rb-java-step-into-')), project = path.join(root, 'project'); t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }));
  const file = path.join(project, 'src', 'main', 'java', 'fixture', 'StepFixture.java'), rootUri = pathToFileURL(project).href;
  await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, lines.join('\n')); await fs.copyFile(path.join(__dirname, 'fixtures', 'java', 'debugger', 'pom.xml'), path.join(project, 'pom.xml'));
  const settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]), launch = resolveLaunch({ javaHome, serverPath, debugBundlePath, storagePath: path.join(root, 'jdt') }), lsp = new StdioLsp(launch), clients = [];
  const command = (name, ...args) => lsp.request('workspace/executeCommand', { command: name, arguments: args }), usual = require('../package.json').contributes.configuration.properties['rocketbrain.java.stepFilters'].default;
  try {
    await lsp.request('initialize', { processId: process.pid, rootUri, workspaceFolders: [{ uri: rootUri, name: 'step-into' }], capabilities: { workspace: { configuration: true } }, initializationOptions: { bundles: launch.bundles, workspaceFolders: [rootUri], settings } }, 75000);
    lsp.notify('initialized', {}); lsp.notify('workspace/didChangeConfiguration', { settings });
    const { projectName } = await until(async () => (await command('vscode.java.resolveMainClass', rootUri))?.find(item => item.mainClass === mainClass), 65000), build = () => command('vscode.java.buildWorkspace', JSON.stringify({ mainClass, projectName, isFullBuild: false }));
    await build(); await command('vscode.java.updateDebugSettings', debugSettings({}, { javaHome }));
    const [modulePaths, classPaths] = await command('vscode.java.resolveClasspath', mainClass, projectName), javaExec = await command('vscode.java.resolveJavaExecutable', mainClass, projectName);
    const start = async wants => {
      const client = new Client(await command('vscode.java.startDebugSession'), wants); clients.push(client);
      await client.request('initialize', { adapterID: 'rocketbrain-java', clientID: 'step', linesStartAt1: true, columnsStartAt1: true, pathFormat: 'path', supportsRunInTerminalRequest: true });
      const started = client.request('launch', { type: 'rocketbrain-java', name: 'step', request: 'launch', mainClass, projectName, modulePaths, classPaths, javaExec, cwd: project, vmArgs: '-Dstdout.encoding=UTF-8', console: 'integratedTerminal', sourcePaths: [], stepFilters: mergeStepFilters(usual) }); started.catch(() => {});
      assert.deepEqual(await client.after(async () => { await client.event('initialized'); await client.request('setBreakpoints', { source: { name: path.basename(file), path: file }, breakpoints: [{ line: line('LINE') }] }); await client.request('configurationDone'); }), ['main(String[])', line('LINE')]); await started; return client;
    };
    const wants = { stepping: { getters: false, loaders: false }, kills: false }, client = await start(wants), labels = () => client.offered.map(target => target.label);
    // The calls inside of the chosen one and before it are over afterwards.
    client.chosen.push('total(base)'); assert.deepEqual(await client.after(async () => assert.equal(await client.steps.into(), true)), ['total(int)', line('TOTAL')]);
    const text = lines[line('LINE') - 1]; assert.deepEqual(labels().toSorted(), ['String.valueOf(total(base))', 'join(shelf.getName(),String.valueOf(total(base)))', 'shelf.getName()', 'total(base)'].toSorted());
    // They begin with the name of the method, without what stands before the dot.
    for (const { label, line: at, column, endLine, endColumn } of client.offered) assert.deepEqual([at, endLine, text.slice(column - 1, endColumn - 1).replace(/\s+/gu, '')], [line('LINE'), line('LINE'), label.replace(/\s+|^(?:String|shelf)\./gu, '')]);
    assert.deepEqual(await client.step('stepOut'), ['main(String[])', line('LINE')]); client.chosen.push(client.offered.find(target => target.label.startsWith('join')).label); assert.deepEqual(await client.after(() => client.steps.into()), ['join(String,String)', line('JOIN')]); assert.deepEqual(labels().toSorted(), ['String.valueOf(total(base))', 'join(shelf.getName(),String.valueOf(total(base)))'].toSorted());
    await client.step('stepOut'); assert.deepEqual(await client.step('next'), ['main(String[])', line('LOADER')]); assert.deepEqual(await client.step('stepIn'), ['findClass(String)', lines.findIndex(text => text.includes('return StepFixture.class')) + 1]);

    // The program runs while its class changes.
    await client.request('continue', { threadId: client.state.threadId }); await until(() => client.text().includes('ready oak5StepFixture'), 20000);
    await fs.writeFile(file, lines.join('\n').replace('return "one"; // WORD', 'return "two"; // WORD')); lsp.notify('workspace/didChangeWatchedFiles', { changes: [{ uri: pathToFileURL(file).href, type: 2 }] });
    // The engine hears of the file in its own time, so the first build may be one without it.
    const { changedClasses, errorMessage } = await until(async () => { await build(); const answer = await client.request('redefineClasses'); return (answer.errorMessage || answer.changedClasses.length) && answer; }, 30000); assert.deepEqual([errorMessage ?? undefined, changedClasses.toSorted()], [undefined, [mainClass, mainClass + '$Own', mainClass + '$Shelf']]); await until(() => client.text().includes('now two'), 20000);
    await fs.writeFile(file, lines.join('\n')); lsp.notify('workspace/didChangeWatchedFiles', { changes: [{ uri: pathToFileURL(file).href, type: 2 }] }); await client.request(REQUEST, { action: 'stop' }); await client.event('terminated'); await build();

    // Past the getter to the next call of the line, and past the class loader to the next line.
    wants.stepping = { getters: true, loaders: true }; wants.kills = true; const second = await start(wants);
    assert.deepEqual(await second.step('stepIn'), ['total(int)', line('TOTAL')]); assert.equal(second.messages.filter(message => message.event === 'stopped').length, 2, 'the client sees one step');
    await second.step('stepOut'); assert.deepEqual(await second.step('stepIn'), ['join(String,String)', line('JOIN')]); await second.step('stepOut'); await second.step('next'); assert.deepEqual(await second.step('stepIn'), ['main(String[])', line('AFTER')]);
    // Kill the debug process immediately: its shutdown hook does not write. Ctrl+C, the usual way, reaches it only when this process takes Ctrl+C itself.
    await second.request('continue', { threadId: second.state.threadId }); await until(() => second.text().includes('ready'), 20000); await second.request(REQUEST, { action: 'stop' }); await second.event('terminated'); assert.doesNotMatch(second.text(), /closed/u);
  } finally { for (const client of clients) client.adapter.dispose(); await lsp.close(); }
});
