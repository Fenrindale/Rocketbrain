'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { pathToFileURL } = require('node:url');
const { JavaDebugAdapter } = require('../src/java/debug-adapter');
const { EXCEPTION_ACTIONS_REQUEST } = require('../src/java/debug-exceptions');
const { plainConsoleText } = require('../src/java/debug-process');
const { BREAKPOINT_ACTIONS_BUILD, resolveDebugBundle } = require('../src/java/debug-runtime');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { StdioLsp, until } = require('./helpers/stdio-lsp');

const runtimeConfig = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const lines = [
  'package fixture;',
  'public class ActionFixture {',
  '    static volatile long ticks;',
  '    int total = 1;',
  '    int grow(int by) {',
  '        total += by; // GROW',
  '        return total;',
  '    }',
  '    static void say(String text) { System.out.println(text); }',
  '    static void pair(String name) {',
  '        String own = name; // PAIR',
  '        say("pair " + own);',
  '    }',
  '    static void loop(int rounds) {',
  '        for (int i = 0; i < rounds; i++) {',
  '            ticks += 0; // LOOP',
  '        }',
  '    }',
  '    public static void main(String[] args) throws Exception {',
  '        Thread ticker = new Thread(() -> { while (true) { ticks++; try { Thread.sleep(1); } catch (InterruptedException e) { return; } } }, "ticker");',
  '        ticker.setDaemon(true);',
  '        ticker.start();',
  '        ActionFixture fixture = new ActionFixture();',
  '        int one = 1; // MAIN',
  '        one = fixture.grow(one); // CALL',
  '        one = fixture.grow(one); // AGAIN',
  '        say("grown " + one); // GROWN',
  '        loop(Integer.parseInt(args[0]));',
  '        Thread left = new Thread(() -> pair("left"), "left"), right = new Thread(() -> pair("right"), "right");',
  '        left.start(); right.start(); left.join(); right.join();',
  '        try { throw new IllegalStateException("on purpose"); } catch (IllegalStateException e) { say("caught"); }',
  '        say("end"); // END',
  '    }',
  '    static int later() { for (long from = ticks; ticks < from + 5;) Thread.onSpinWait(); return 7; }',
  '}'
];
// Several threads that meet at the breakpoints. The first argument names what they do.
const turns = [
  'package fixture;',
  'public class TurnFixture {',
  '    static volatile boolean go, open;',
  '    static final java.util.concurrent.CountDownLatch coming = new java.util.concurrent.CountDownLatch(2);',
  '    static volatile long ticks;',
  '    static void nap(long time) { try { Thread.sleep(time); } catch (InterruptedException e) { } }',
  '    static void say(String text) { System.out.println(text); }',
  '    static int slow() { go = true; for (long end = System.nanoTime() + 1_500_000_000L; System.nanoTime() < end;) Thread.onSpinWait(); return 7; }',
  '    static int needs() { go = true; for (long from = ticks; ticks < from + 700;) Thread.onSpinWait(); return 8; }',
  '    static void own() {',
  '        say("own"); // OWN',
  '    }',
  '    static void other() {',
  '        while (!go) nap(1);',
  '        nap(200);',
  '        say("other"); // OTHER',
  '    }',
  '    static void early() {',
  '        nap(20); // EARLY',
  '        go = true; // GO',
  '        nap(300); // NAP',
  '        ticks++; // QUICK',
  '        nap(3000); // LONG',
  '        say("early"); // LAST',
  '    }',
  '    static void late() {',
  '        while (!go) nap(1);',
  '        say("late"); // LATE',
  '    }',
  '    static void waits() {',
  '        go = true; // WAITS',
  '        while (!open) Thread.onSpinWait(); // WAITING',
  '        say("waited");',
  '    }',
  '    static void helps() {',
  '        while (!go) nap(1);',
  '        say("helps"); // HELPS',
  '        open = true;',
  '    }',
  '    static void meets() {',
  '        coming.countDown(); while (coming.getCount() > 0) Thread.onSpinWait();',
  '        SwapFixture.meet();',
  '    }',
  '    static void rests() {',
  '        while (!go) nap(1);',
  '        say("rests"); // WOKE',
  '        nap(700); // REST',
  '        ticks++;',
  '    }',
  '    static void ends() {',
  '        go = true; // ENDS',
  '        nap(400); System.exit(0); // EXIT',
  '    }',
  '    static int pass(int value) {',
  '        go = true;',
  '        nap(200); // PASS',
  '        return value;',
  '    }',
  '    static int deep(int value) {',
  '        return value + 1; // DEEP',
  '    }',
  '    static void smart() {',
  '        say("smart " + deep(pass(1))); // SMART',
  '    }',
  '    static boolean never() { for (long end = System.nanoTime() + 300_000_000L; System.nanoTime() < end;) Thread.onSpinWait(); return false; }',
  '    static void busy() {',
  '        while (!open) {',
  '            ticks += 0; // BUSY',
  '        }',
  '    }',
  '    static volatile long turned;',
  '    static void spins() {',
  '        long round = 0;',
  '        while (!open) {',
  '            round++;',
  '            turned++; // SPIN',
  '        }',
  '    }',
  '    static void tumble() {',
  '        turned++; // TUMBLE',
  '        try { throw new IllegalStateException(); } catch (IllegalStateException e) { }',
  '    }',
  '    static void beats() {',
  '        while (!open) {',
  '            nap(12); // BEAT',
  '        }',
  '    }',
  '    static final Object lock = new Object();',
  '    static int locked() { synchronized (lock) { return 5; } }',
  '    static void holds() {',
  '        synchronized (lock) {',
  '            go = true;',
  '            say("holds"); // HOLDS',
  '        }',
  '    }',
  '    static void asks() {',
  '        while (!go) nap(1);',
  '        nap(100);',
  '        say("asks"); // ASKS',
  '    }',
  '    static int leave(int code) { System.exit(code); return 0; }',
  '    static int total;',
  '    static void adds() { nap(1); total++; nap(1); }',
  '    static void counts() {',
  '        adds(); // ADDS',
  '        say("counted");',
  '    }',
  '    static void spin() { for (long end = System.nanoTime() + 3_000_000L; System.nanoTime() < end;) Thread.onSpinWait(); }',
  '    static void races() {',
  '        for (int round = 0; round < 1000; round++) {',
  '            spin(); // RACES',
  '            ticks += 0;',
  '            nap(300);',
  '        }',
  '    }',
  '    static void swap() {',
  '        new Thread(() -> SwapFixture.order(1)).start(); new Thread(SwapFixture::poll).start(); nap(400);',
  '        say("here"); // HERE',
  '        SwapFixture.stay = false;',
  '    }',
  '    static void both(Runnable one, Runnable two) throws Exception {',
  '        Thread first = new Thread(one, "first"), second = new Thread(two, "second");',
  '        first.start(); second.start(); first.join(); second.join();',
  '    }',
  '    public static void main(String[] args) throws Exception {',
  '        Thread ticker = new Thread(() -> { while (true) { ticks++; nap(1); } }, "ticker");',
  '        ticker.setDaemon(true); ticker.start();',
  '        if (args[0].equals("mixed")) both(TurnFixture::own, TurnFixture::other);',
  '        else if (args[0].equals("steps")) both(TurnFixture::early, TurnFixture::late);',
  '        else if (args[0].equals("swap")) swap();',
  '        else if (args[0].equals("waits")) both(TurnFixture::waits, TurnFixture::helps);',
  '        else if (args[0].equals("rests")) both(TurnFixture::own, TurnFixture::rests);',
  '        else if (args[0].equals("ends")) both(TurnFixture::ends, TurnFixture::late);',
  '        else if (args[0].equals("smart")) both(TurnFixture::smart, TurnFixture::late);',
  '        else if (args[0].equals("meet")) both(TurnFixture::meets, TurnFixture::meets);',
  '        else if (args[0].equals("three")) { Thread third = new Thread(TurnFixture::own); third.start(); both(TurnFixture::other, TurnFixture::late); third.join(); }',
  '        else if (args[0].equals("busy")) busy();',
  '        else if (args[0].equals("tumbles")) while (true) tumble();',
  '        else if (args[0].equals("beats")) both(TurnFixture::spins, TurnFixture::beats);',
  '        else if (args[0].equals("locks")) both(TurnFixture::holds, TurnFixture::asks);',
  '        else if (args[0].equals("counts")) counts();',
  '        else if (args[0].equals("races")) races();',
  '        else if (args[0].equals("light")) { Thread light = Thread.ofVirtual().start(TurnFixture::own); new Thread(TurnFixture::late).start(); other(); light.join(); }',
  '        else own();',
  '        nap(300); say("end");',
  '    }',
  '}'
];
// The frame of the first thread could be dropped, that of the second one sleeps and is out of date after the change.
const swapped = price => ['package fixture;', 'class SwapFixture {', '    static volatile boolean stay = true;', `    static int price() { return ${price}; }`,
  '    static void order(int number) {', '        TurnFixture.say("order " + number + " begins");', '        while (stay) Thread.onSpinWait();', '        TurnFixture.say("order " + number + ", price " + price());', '    }',
  '    static void poll() {', '        while (stay) TurnFixture.nap(5);', `        TurnFixture.say("poll ${price}");`, '    }',
  '    static void meet() {', `        TurnFixture.say("meet ${price}"); // MEET`, '    }', '}'].join('\n');
const lineIn = (text, mark) => text.findIndex(text => text.includes('// ' + mark)) + 1, line = mark => lineIn(lines, mark), turn = mark => lineIn(turns, mark), at = (mark, method) => `fixture.ActionFixture.${method}(ActionFixture.java:${line(mark)})`;
const mode = told => ({ mode: 'rocketbrain:' + JSON.stringify(told) });

// The client side of the adapter, as the editor uses it.
class Client {
  constructor(port) {
    const events = new EventEmitter(), vscode = { EventEmitter: class { constructor() { this.event = callback => { events.on('message', callback); return { dispose() {} }; }; } fire(value) { events.emit('message', value); } dispose() {} } };
    this.adapter = new JavaDebugAdapter(vscode, port, () => {}, undefined, () => {}, undefined, undefined, undefined, () => {}, 'UTF-8', undefined, () => this.actions);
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
  // The next stop after the messages that were read before.
  async stop(time = 60000) {
    const index = await until(() => { const found = this.messages.findIndex((message, index) => index >= (this.read || 0) && message.event === 'stopped'); return found >= 0 && { found }; }, time);
    this.read = index.found + 1; return this.messages[index.found].body;
  }
  stops() { return this.messages.filter(message => message.event === 'stopped').length; }
  end() { return until(() => this.messages.find(message => message.event === 'terminated'), 60000); }
  async frames(threadId) { return (await this.request('stackTrace', { threadId, startFrame: 0, levels: 20 })).stackFrames; }
  async value(threadId, expression) { return (await this.request('evaluate', { expression, frameId: (await this.frames(threadId))[0].id, context: 'watch' })).result; }
  text(category) { return plainConsoleText(this.messages.filter(message => message.event === 'output' && (!category || message.body.category === category)).map(message => message.body.output).join('')).replaceAll('\r\n', '\n'); }
  // What the breakpoints have logged, without the lines about the process.
  logged() { return this.text('console').split('\n').slice(2).join('\n').replace(/Disconnected from[^]*$/u, ''); }
}

test('a breakpoint stops the program, its thread or nothing, and logs each part that was asked for', { skip: !runtimeConfig, timeout: 900000 }, async t => {
  const { javaHome, serverPath, debugBundlePath } = JSON.parse(await fs.readFile(runtimeConfig, 'utf8'));
  if (resolveDebugBundle(debugBundlePath, serverPath)?.build !== BREAKPOINT_ACTIONS_BUILD) return t.skip('The Java debugger of this engine does not know the actions of a breakpoint.');
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rb-java-breakpoint-actions-')), project = path.join(root, 'project');
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }));
  const file = path.join(project, 'src', 'main', 'java', 'fixture', 'ActionFixture.java'), rootUri = pathToFileURL(project).href;
  await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, lines.join('\n'));
  const turnFile = path.join(path.dirname(file), 'TurnFixture.java'), swapFile = path.join(path.dirname(file), 'SwapFixture.java'); await fs.writeFile(turnFile, turns.join('\n')); await fs.writeFile(swapFile, swapped(1));
  await fs.copyFile(path.join(__dirname, 'fixtures', 'java', 'debugger', 'pom.xml'), path.join(project, 'pom.xml'));
  const settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]);
  const launch = resolveLaunch({ javaHome, serverPath, debugBundlePath, storagePath: path.join(root, 'jdt') }), lsp = new StdioLsp(launch), mainClass = 'fixture.ActionFixture';
  const command = (name, ...args) => lsp.request('workspace/executeCommand', { command: name, arguments: args }), clients = [];
  try {
    await lsp.request('initialize', { processId: process.pid, rootUri, workspaceFolders: [{ uri: rootUri, name: 'actions' }], capabilities: { workspace: { configuration: true } },
      initializationOptions: { bundles: launch.bundles, workspaceFolders: [rootUri], settings } }, 75000);
    lsp.notify('initialized', {}); lsp.notify('workspace/didChangeConfiguration', { settings });
    const { projectName } = await until(async () => (await command('vscode.java.resolveMainClass', rootUri))?.find(item => item.mainClass === mainClass), 65000);
    await command('vscode.java.buildWorkspace', JSON.stringify({ mainClass, projectName, isFullBuild: false }));
    const [modulePaths, classPaths] = await command('vscode.java.resolveClasspath', mainClass, projectName), javaExec = await command('vscode.java.resolveJavaExecutable', mainClass, projectName);
    const pointsIn = (file, client, ...breakpoints) => client.request('setBreakpoints', { source: { name: path.basename(file), path: file }, breakpoints }), points = (...args) => pointsIn(file, ...args), turnPoints = (...args) => pointsIn(turnFile, ...args);
    const start = async (rounds, setup, mainClass = 'fixture.ActionFixture') => {
      const client = new Client(await command('vscode.java.startDebugSession')); clients.push(client);
      await client.request('initialize', { adapterID: 'rocketbrain-java', clientID: 'actions', linesStartAt1: true, columnsStartAt1: true, pathFormat: 'path', supportsRunInTerminalRequest: true });
      const charset = ['stdout', 'stderr', 'stdin'].map(name => `-D${name}.encoding=UTF-8`).join(' ');
      const started = client.request('launch', { type: 'rocketbrain-java', name: 'actions', request: 'launch', mainClass, projectName, modulePaths, classPaths, javaExec, cwd: project, vmArgs: charset, console: 'integratedTerminal', sourcePaths: [], args: String(rounds) });
      started.catch(() => {});
      await until(() => client.messages.find(message => message.event === 'initialized'), 60000);
      await setup(client); await client.request('configurationDone'); await started; return client;
    };
    const startTurns = (what, setup) => start(what, setup, 'fixture.TurnFixture'), stopName = async (client, { threadId }) => (await client.request('threads')).threads.find(({ id }) => id === threadId).name;
    const run = (client, threadId) => client.request('continue', { threadId }), pause = () => new Promise(done => setTimeout(done, 250));
    // How far the other thread comes while this one is stopped.
    const moved = async (client, threadId) => { const before = Number(await client.value(threadId, 'ticks')); await pause(); return Number(await client.value(threadId, 'ticks')) - before; };

    await t.test('All stops every thread, also after a step, and Thread only the one that hit', async () => {
      const client = await start(1, client => points(client, { line: line('MAIN') }, { line: line('GROWN'), ...mode({ suspend: 'thread' }) }));
      const { threadId, ...stop } = await client.stop();
      assert.equal(stop.allThreadsStopped, true); assert.equal(await moved(client, threadId), 0, 'the other thread stands');
      await client.request('next', { threadId }); const step = await client.stop();
      assert.deepEqual([step.reason, step.allThreadsStopped], ['step', true]); assert.equal((await client.frames(threadId))[0].line, line('CALL')); assert.equal(await moved(client, threadId), 0);
      assert.equal((await run(client, threadId)).allThreadsContinued, true);
      const own = await client.stop(); assert.equal(own.allThreadsStopped, false); assert.ok(await moved(client, threadId) > 0, 'the other thread runs on');
      await client.request('next', { threadId }); const next = await client.stop();
      assert.deepEqual([next.reason, next.allThreadsStopped], ['step', false]); assert.ok(await moved(client, threadId) > 0, 'a step of a thread that stands alone leaves the others alone');
      await run(client, threadId); await client.end(); assert.equal(client.stops(), 4); assert.equal(client.text('stdout'), `grown 4\n${/pair right\npair left/u.test(client.text('stdout')) ? 'pair right\npair left' : 'pair left\npair right'}\ncaught\nend\n`);
    });

    await t.test('an expression that needs another thread gets it, and the others stand again after it', async () => {
      const client = await start(1, client => points(client, { line: line('MAIN') }, { line: line('PAIR') })), { threadId } = await client.stop();
      assert.deepEqual(await Promise.all([client.value(threadId, 'later()'), client.value(threadId, 'later() + 1')]), ['7', '8']); assert.equal(await moved(client, threadId), 0);
      await client.request('next', { threadId }); assert.equal((await client.stop()).reason, 'step'); assert.equal(await moved(client, threadId), 0); await run(client, threadId);
      // What another thread hits in the meantime waits until the program goes on.
      const first = await client.stop(); assert.equal(await client.value(first.threadId, 'later()'), '7'); assert.equal(await moved(client, first.threadId), 0); assert.equal(client.stops(), 3); await run(client, first.threadId);
      const second = await client.stop(); assert.notEqual(second.threadId, first.threadId); assert.equal(second.allThreadsStopped, true); await run(client, second.threadId); await client.end(); assert.equal(client.stops(), 4);
    });

    await t.test('a frame that is dropped stands as its breakpoint has stopped it', async () => {
      for (const suspend of ['thread', 'all']) {
        const client = await start(1, client => points(client, { line: line('GROW'), ...mode({ suspend }) })), { threadId } = await client.stop();
        await client.request('restartFrame', { frameId: (await client.frames(threadId))[0].id }); const stop = await client.stop();
        assert.deepEqual([stop.reason, stop.allThreadsStopped], ['restartframe', suspend === 'all']); assert.equal(await moved(client, threadId) > 0, suspend === 'thread');
        client.adapter.dispose();
      }
    });

    await t.test('a second thread that hits in the same moment is told when the program goes on', async () => {
      const client = await start(1, client => points(client, { line: line('PAIR') })), names = new Set();
      for (let i = 0; i < 2; i++) {
        const { threadId, allThreadsStopped } = await client.stop(); assert.equal(allThreadsStopped, true);
        names.add(await client.value(threadId, 'name')); assert.equal(await moved(client, threadId), 0); assert.equal(client.stops(), i + 1); await run(client, threadId);
      }
      assert.deepEqual([...names].sort(), ['"left"', '"right"']); await client.end(); assert.match(client.text('stdout'), /end\n$/u);
    });

    await t.test('an expression of a thread that stands alone comes to its end when another thread stops the program', async () => {
      for (const [expression, value] of [['slow()', '7'], ['needs()', '8']]) {
        const client = await startTurns('mixed', client => turnPoints(client, { line: turn('OWN'), ...mode({ suspend: 'thread' }) }, { line: turn('OTHER') })), own = await client.stop(); assert.equal(own.allThreadsStopped, false);
        assert.equal(await client.value(own.threadId, expression), value); const other = await client.stop(); assert.equal(other.allThreadsStopped, true); assert.notEqual(other.threadId, own.threadId);
        assert.equal(await moved(client, other.threadId), 0); await run(client, other.threadId);
        const again = await client.stop(); assert.deepEqual([again.threadId, again.allThreadsStopped], [own.threadId, false], 'it stands alone as before'); await run(client, own.threadId); await client.end(); assert.match(client.text('stdout'), /end\n$/u);
      }
    });

    await t.test('the steps stay in one thread, and what another one has hit is told when the program goes on', async () => {
      const client = await start(1, client => points(client, { line: line('PAIR') })), first = await client.stop();
      for (let i = 0; i < 2; i++) { await client.request('next', { threadId: first.threadId }); const step = await client.stop(); assert.deepEqual([step.reason, step.threadId], ['step', first.threadId]); await pause(); assert.equal(client.stops(), i + 2); }
      assert.equal((await client.frames(first.threadId))[0].line, line('PAIR') + 2); await run(client, first.threadId);
      const second = await client.stop(); assert.equal(second.reason, 'breakpoint'); assert.notEqual(second.threadId, first.threadId); assert.equal((await client.frames(second.threadId))[0].line, line('PAIR')); await run(client, second.threadId); await client.end();
      // The other thread comes to its breakpoint during a step. A step that takes long may wait for it, so then it is told.
      const late = await startTurns('steps', client => turnPoints(client, { line: turn('EARLY') }, { line: turn('LATE') })), { threadId } = await late.stop(); assert.equal(await stopName(late, { threadId }), 'Thread [first]');
      for (const mark of ['GO', 'NAP', 'QUICK', 'LONG']) { await late.request('next', { threadId }); const step = await late.stop(); assert.deepEqual([step.reason, step.threadId, (await late.frames(threadId))[0].line], ['step', threadId, turn(mark)]); }
      await pause(); assert.equal(late.stops(), 5); await late.request('next', { threadId });
      const other = await late.stop(); assert.deepEqual([other.reason, other.allThreadsStopped, await stopName(late, other)], ['breakpoint', true, 'Thread [second]']); await run(late, other.threadId);
      const step = await late.stop(); assert.deepEqual([step.reason, step.threadId], ['step', threadId]); await run(late, threadId); await late.end(); assert.equal(late.text('stdout'), 'late\nearly\nend\n');
    });

    await t.test('two breakpoints at one place that stop the thread alone leave the others alone', async () => {
      const client = await startTurns('own', async client => { await turnPoints(client, { line: turn('OWN'), ...mode({ suspend: 'thread' }) }); await client.request('setFunctionBreakpoints', { breakpoints: [{ name: 'fixture.TurnFixture#own', ...mode({ suspend: 'thread' }) }] }); });
      const { threadId } = await client.stop(); await client.stop(); assert.deepEqual(client.messages.filter(message => message.event === 'stopped').map(({ body }) => body.allThreadsStopped), [false, false]);
      assert.ok(await moved(client, threadId) > 0); await run(client, threadId); await client.end(); assert.equal(client.stops(), 2);
    });

    // The engine hears of the file in its own time, so the first build may be one without it.
    const written = text => fs.writeFile(swapFile, text).then(() => lsp.notify('workspace/didChangeWatchedFiles', { changes: [{ uri: pathToFileURL(swapFile).href, type: 2 }] }));
    const built = () => command('vscode.java.buildWorkspace', JSON.stringify({ mainClass, projectName, isFullBuild: false }));
    const changed = async (client, text) => {
      await written(text); const { changedClasses, errorMessage } = await until(async () => { await built(); const answer = await client.request('redefineClasses'); return answer.changedClasses.length && answer; }, 30000);
      assert.deepEqual([changedClasses, errorMessage], [['fixture.SwapFixture'], undefined]);
    };

    await t.test('changed code leaves the threads alone that stand only because the program does', async () => {
      const client = await startTurns('swap', client => turnPoints(client, { line: turn('HERE') })), { threadId } = await client.stop();
      await changed(client, swapped(2)); await pause(); assert.equal(client.stops(), 1);
      await run(client, threadId); await client.end(); assert.deepEqual(client.text('stdout').trim().split('\n').sort(), ['end', 'here', 'order 1 begins', 'order 1, price 2', 'poll 1']);
    });

    // Two threads at one breakpoint: the one that was told, and the other one, which stands there too.
    const meet = async () => {
      const client = await startTurns('meet', client => pointsIn(swapFile, client, { line: lineIn(swapped(1).split('\n'), 'MEET') })), first = await client.stop(); await pause();
      const { threads } = await client.request('threads'), other = threads.find(({ id, name }) => /\[(?:first|second)\]/u.test(name) && id !== first.threadId).id; return { client, first: first.threadId, other };
    };

    await t.test('a frame that is reset stands again at once, wherever its thread stood', async () => {
      const { client, first, other } = await meet(); await client.request('restartFrame', { frameId: (await client.frames(other))[0].id });
      const again = await client.stop(5000); assert.deepEqual([again.threadId, again.reason, again.allThreadsStopped], [other, 'restartframe', true]); await run(client, first); await client.end(); assert.equal(client.stops(), 2);
      // The thread stands alone, and another one is making a step.
      const alone = await startTurns('rests', client => turnPoints(client, { line: turn('OWN'), ...mode({ suspend: 'thread' }) }, { line: turn('WOKE') })), own = (await alone.stop()).threadId; assert.equal(await alone.value(own, 'go = true'), 'true');
      const { threadId } = await alone.stop(); assert.notEqual(threadId, own); await alone.request('next', { threadId }); await alone.stop(); assert.equal((await alone.frames(threadId))[0].line, turn('REST'));
      const frameId = (await alone.frames(own))[0].id; await alone.request('next', { threadId }); await alone.request('restartFrame', { frameId }); const reset = await alone.stop(5000), step = await alone.stop();
      assert.deepEqual([reset.threadId, reset.reason, reset.allThreadsStopped, step.threadId, step.reason, step.allThreadsStopped], [own, 'restartframe', false, threadId, 'step', true]);
      assert.equal((await alone.frames(own))[0].line, turn('OWN')); assert.equal(await moved(alone, own), 0); alone.adapter.dispose();
    });

    await t.test('changed code stands again in each thread that was hit in it', async () => {
      const { client, first, other } = await meet();
      await changed(client, swapped(3)); const told = [await client.stop(5000), await client.stop(5000)]; assert.deepEqual(told.map(({ threadId }) => threadId).sort(), [first, other].sort()); assert.ok(told.every(({ reason, allThreadsStopped }) => reason === 'step' && allThreadsStopped));
      await run(client, first); await client.end(); assert.equal(client.stops(), 3); assert.deepEqual(client.text('stdout').trim().split('\n'), ['meet 3', 'meet 3', 'end']);
    });

    await t.test('a step that is refused changes nothing for the one that is still on its way', async () => {
      const twice = (client, threadId, command = 'next') => Promise.allSettled([client.request(command, { threadId }), client.request(command, { threadId })]);
      const client = await startTurns('waits', client => turnPoints(client, { line: turn('WAITS') }, { line: turn('HELPS') })), { threadId } = await client.stop(); await client.request('next', { threadId }); await client.stop();
      assert.deepEqual((await twice(client, threadId)).map(({ status }) => status), ['fulfilled', 'rejected']);
      const helps = await client.stop(5000); assert.deepEqual([helps.reason, helps.allThreadsStopped, await stopName(client, helps)], ['breakpoint', true, 'Thread [second]']); await run(client, helps.threadId);
      assert.deepEqual([(await client.stop()).reason, client.stops()], ['step', 4]); await run(client, threadId); await client.end();
      for (const suspend of ['thread', 'all']) {
        const client = await startTurns('steps', client => turnPoints(client, { line: turn('EARLY'), ...mode({ suspend }) })), { threadId } = await client.stop();
        await twice(client, threadId); const step = await client.stop(); assert.deepEqual([step.reason, step.allThreadsStopped], ['step', suspend === 'all']); client.adapter.dispose();
      }
    });

    await t.test('a stop of the whole program stays when a key for the thread that stood alone was pressed before it', async () => {
      for (const command of ['continue', 'next']) {
        const client = await startTurns('mixed', client => turnPoints(client, { line: turn('OWN'), ...mode({ suspend: 'thread' }) }, { line: turn('OTHER') })), own = await client.stop(), frameId = (await client.frames(own.threadId))[0].id;
        const [value, answer] = await Promise.all([client.request('evaluate', { expression: 'slow()', frameId, context: 'watch' }), client.request(command, { threadId: own.threadId })]); assert.equal(value.result, '7'); if (command === 'continue') assert.equal(answer.allThreadsContinued, false);
        const other = await client.stop(); assert.notEqual(other.threadId, own.threadId); assert.equal(other.allThreadsStopped, true); await pause();
        assert.equal((await client.frames(other.threadId))[0].line, turn('OTHER')); assert.equal(await moved(client, other.threadId), 0); assert.ok(client.stops() > 2, 'the client hears that all stand, as it takes the thread of the request for a running one');
        client.adapter.dispose();
      }
    });

    await t.test('a key for a thread that only passes a breakpoint leaves the stop of the whole program alone', async () => {
      for (const action of [mode({ suspend: 'none' }), { condition: 'turned < 0' }]) {
        const client = await startTurns('beats', client => turnPoints(client, { line: turn('BEAT') }, { line: turn('SPIN'), ...action })), first = await until(async () => (await client.request('threads')).threads.find(({ name }) => name === 'Thread [first]')?.id, 60000);
        for (let i = 0; i < 5; i++) {
          const { threadId } = await client.stop(), before = await client.value(threadId, 'turned'); await pause(); assert.equal(await client.value(threadId, 'turned'), before, `round ${i}`);
          // The key is pressed again and again until the next stop is seen.
          client.read = client.messages.length; const keys = [client.request('continue', { threadId })];
          while (!client.messages.slice(client.read).some(({ event }) => event === 'stopped')) { keys.push(client.request('continue', { threadId: first })); await new Promise(done => setTimeout(done, 6)); }
          await Promise.all(keys);
        }
        client.adapter.dispose();
      }
    });

    await t.test('an expression in a thread that passes a breakpoint gets the other threads too', async () => {
      for (const action of [mode({ suspend: 'none' }), { condition: 'turned < 0' }]) {
        const client = await startTurns('beats', client => turnPoints(client, { line: turn('BEAT') }, { line: turn('SPIN'), ...action })); let stop = await client.stop(), value;
        const first = (await client.request('threads')).threads.find(({ name }) => name === 'Thread [first]').id;
        // Between two of its hits nothing can be evaluated in it.
        for (let i = 0; i < 20 && !value; i++) {
          value = await client.value(first, 'needs()').catch(error => { if (!/suspended by step or breakpoint|not suspended/u.test(error.message)) throw error; });
          if (!value) { await run(client, stop.threadId); stop = await client.stop(); }
        }
        assert.equal(value, '8'); assert.equal(await moved(client, stop.threadId), 0, 'the others stand again');
        const turned = Number(await client.value(stop.threadId, 'turned')); await run(client, stop.threadId); await client.stop(); assert.ok(Number(await client.value(stop.threadId, 'turned')) > turned, 'it goes on with the others');
        client.adapter.dispose();
      }
    });

    await t.test('nothing is evaluated in a thread of a running program that only passes a breakpoint, as it would stand after that', async () => {
      const client = await startTurns('beats', client => turnPoints(client, { line: turn('SPIN') })), { threadId } = await client.stop();
      await turnPoints(client, { line: turn('SPIN'), ...mode({ suspend: 'none', log: 'turned' }) }); await run(client, threadId);
      for (let i = 0; i < 3; i++) {
        const [{ id: frameId }] = await until(async () => { const frames = await client.frames(threadId); return frames.length && frames; }, 60000);
        await assert.rejects(client.request('evaluate', { expression: 'never()', frameId, context: 'watch' }), /the thread is not suspended/u);
        const logged = client.logged().length; await until(() => client.logged().length > logged, 10000);
      }
      client.adapter.dispose();
    });

    await t.test('an expression that waits for a stopped thread keeps nobody from going on', async () => {
      const waiting = async suspend => {
        const client = await startTurns('locks', client => turnPoints(client, { line: turn('HOLDS'), ...mode({ suspend: 'thread' }) }, { line: turn('ASKS'), ...mode({ suspend }) }));
        const holds = (await client.stop()).threadId, asks = (await client.stop()).threadId, [{ id: frameId }] = await client.frames(asks), value = client.request('evaluate', { expression: 'locked()', frameId, context: 'watch' }); value.catch(() => {});
        await pause(); await pause(); return { client, holds, asks, value };
      };
      // The other thread can be looked at, stepped and let go, and then the value is there.
      const { client, holds, asks, value } = await waiting('thread'); assert.equal((await client.frames(holds))[0].line, turn('HOLDS')); assert.equal(await client.value(holds, 'go'), 'true');
      await client.request('next', { threadId: holds }); assert.deepEqual(await client.stop().then(({ threadId, reason }) => [threadId, reason]), [holds, 'step']); await run(client, holds); assert.equal((await value).result, '5');
      assert.equal((await client.frames(asks))[0].line, turn('ASKS')); await run(client, asks); await client.end(); assert.equal(client.text('stdout'), 'holds\nasks\nend\n');
      for (const suspend of ['thread', 'all']) {
        // So does the thread of the expression, as soon as that has ended; a step that was waiting for it is over as well.
        const { client, holds, asks, value } = await waiting(suspend), step = client.request('next', { threadId: asks }); await run(client, asks); await step; await assert.rejects(value, /The program was resumed before/u);
        await pause(); assert.equal(client.text('stdout'), ''); assert.equal((await client.frames(holds))[0].line, turn('HOLDS')); await run(client, holds); await client.end(); assert.equal(client.text('stdout'), 'holds\nasks\nend\n');
      }
      const stopped = await waiting('all'); await stopped.client.request('disconnect', { terminateDebuggee: true }); await stopped.client.end();
    });

    await t.test('an expression goes on in a thread that waits to be told, also when another one stops the program first', async () => {
      const client = await startTurns('three', client => turnPoints(client, ...['OWN', 'OTHER', 'LATE'].map(mark => ({ line: turn(mark) })))), own = (await client.stop()).threadId;
      // Both others come to their breakpoints during this one.
      assert.equal(await client.value(own, 'needs()'), '8'); const other = (await client.request('threads')).threads.find(({ name }) => name === 'Thread [first]').id;
      const [{ id: frameId }] = await client.frames(other), value = client.request('evaluate', { expression: 'slow()', frameId, context: 'watch' }); await run(client, own); const late = await client.stop(); assert.equal(await stopName(client, late), 'Thread [second]'); assert.equal((await value).result, '7');
      assert.equal(await moved(client, late.threadId), 0); await run(client, late.threadId); assert.equal((await client.stop()).threadId, other); await run(client, other); await client.end(); assert.equal(client.stops(), 3);
    });

    await t.test('the variables of a thread that only stands with the others can be read at every stop', async () => {
      const client = await startTurns('beats', client => turnPoints(client, { line: turn('BEAT') })); let stop = await client.stop(), before = -1;
      const first = (await client.request('threads')).threads.find(({ name }) => name === 'Thread [first]').id;
      for (let i = 0; i < 4; i++) {
        const round = Number(await client.value(first, 'round')); assert.ok(round > before, `${before} and then ${round}`); before = round;
        await run(client, stop.threadId); stop = await client.stop();
      }
      client.adapter.dispose();
    });

    await t.test('an expression can end the program', async () => {
      for (const suspend of ['thread', 'all']) {
        const client = await startTurns('own', client => turnPoints(client, { line: turn('OWN'), ...mode({ suspend }) })), { threadId } = await client.stop();
        await assert.rejects(client.value(threadId, 'leave(3)'), /The expression has ended the program/u); await client.end(); assert.equal(client.messages.find(({ event }) => event === 'exited').body.exitCode, 3);
      }
    });

    await t.test('a step is over with every stop on its way', async () => {
      for (const [command, point, reason] of [['setDataBreakpoints', { dataId: 'fixture.TurnFixture#total', accessType: 'write' }, 'data breakpoint'], ['setFunctionBreakpoints', { name: 'fixture.TurnFixture#adds' }, 'function breakpoint']]) {
        const client = await startTurns('counts', async client => { await turnPoints(client, { line: turn('ADDS') }); await client.request(command, { breakpoints: [{ ...point, ...mode({ suspend: 'all' }) }] }); }), { threadId } = await client.stop();
        await client.request('next', { threadId }); assert.equal((await client.stop()).reason, reason); await run(client, threadId); await client.end(); assert.equal(client.stops(), 2);
      }
      for (const command of ['next', 'rocketbrain/forceStepOver']) {
        const client = await startTurns('steps', client => turnPoints(client, { line: turn('LONG') })), { threadId } = await client.stop();
        await client.request(command, { threadId }); await pause(); await client.request('pause', { threadId }); assert.equal((await client.stop()).reason, 'pause'); await run(client, threadId); await client.end(); assert.equal(client.stops(), 2, command);
      }
    });

    await t.test('the client hears that the others go on when a step takes long or ends at a stop of its thread alone', async () => {
      const told = client => client.messages.filter(({ event }) => event === 'stopped' || event === 'continued').map(({ event, body }) => [event, body.reason ?? 'all', body.allThreadsStopped ?? body.allThreadsContinued]);
      const alone = await startTurns('smart', client => turnPoints(client, { line: turn('SMART') }, { line: turn('PASS'), ...mode({ suspend: 'thread' }) })), { threadId } = await alone.stop();
      await alone.request('next', { threadId }); await alone.stop(); assert.ok(await moved(alone, threadId) > 0); assert.deepEqual(told(alone), [['stopped', 'breakpoint', true], ['continued', 'all', true], ['stopped', 'breakpoint', false]]); alone.adapter.dispose();
      const long = await startTurns('steps', client => turnPoints(client, { line: turn('LONG') })), first = (await long.stop()).threadId; await long.request('next', { threadId: first }); await long.stop();
      assert.deepEqual(told(long), [['stopped', 'breakpoint', true], ['continued', 'all', true], ['stopped', 'step', true]]); await run(long, first); await long.end();
    });

    await t.test('a second key for a virtual thread that has gone on leaves the stop of another thread alone', async () => {
      const client = await startTurns('light', client => turnPoints(client, { line: turn('OWN') }, { line: turn('OTHER') })), light = await client.stop(); assert.equal(await client.value(light.threadId, 'go = true'), 'true');
      await run(client, light.threadId); const other = await client.stop(); assert.notEqual(other.threadId, light.threadId);
      // It was pressed before the client knew of the other stop.
      client.adapter.stops--; const again = run(client, light.threadId); client.adapter.stops++; assert.equal((await again).allThreadsContinued, false); assert.deepEqual(await client.stop(5000), other, 'the client hears again that all stand');
      assert.equal(await moved(client, other.threadId), 0); assert.equal((await client.frames(other.threadId))[0].line, turn('OTHER'));
      await assert.rejects(client.request('next', { threadId: light.threadId }), /was not suspended/u, 'and that this thread makes no step'); await run(client, other.threadId); await client.end(); assert.equal(client.stops(), 3);
    });

    await t.test('Resume of a virtual thread that has gone on is for the program, and no stop of another thread is lost', async () => {
      const client = await startTurns('light', client => turnPoints(client, ...['OWN', 'OTHER', 'LATE'].map(mark => ({ line: turn(mark) })))), light = await client.stop(); assert.equal(await client.value(light.threadId, 'go = true'), 'true');
      // One of the others comes to its breakpoint while something is evaluated at that of the first.
      await run(client, light.threadId); const late = await client.stop(); assert.equal(await client.value(late.threadId, 'needs()'), '8'); assert.equal((await run(client, light.threadId)).allThreadsContinued, true);
      const other = await client.stop(5000); assert.equal((await client.frames(other.threadId))[0].line, turn('OTHER')); await run(client, other.threadId); await client.end(); assert.equal(client.stops(), 3);
    });

    await t.test('Pause of a virtual thread in the moment of another stop leaves the program as it stands', async () => {
      const client = await startTurns('light', client => turnPoints(client, { line: turn('OWN') }, { line: turn('OTHER') })), light = await client.stop(); assert.equal(await client.value(light.threadId, 'go = true'), 'true'); await run(client, light.threadId);
      const other = await client.stop(); await client.request('pause', { threadId: light.threadId }); await run(client, other.threadId); await until(() => client.messages.find(({ event }) => event === 'terminated'), 15000); assert.equal(client.stops(), 2);
    });

    await t.test('a virtual thread that is let go while something is evaluated in it stays known until that has ended', async () => {
      const client = await startTurns('light', client => turnPoints(client, { line: turn('OWN') }, { line: turn('OTHER') })), { threadId } = await client.stop(), [{ id: frameId }] = await client.frames(threadId);
      const value = client.request('evaluate', { expression: 'slow()', frameId, context: 'watch' }), step = run(client, threadId).then(() => client.request('next', { threadId })); await assert.rejects(value, /The program was resumed before/u);
      await assert.rejects(step, /is still busy with an expression/u); const other = await client.stop(); assert.notEqual(other.threadId, threadId); await run(client, other.threadId); await client.end(); assert.equal(client.stops(), 2);
    });

    await t.test('the client is right about a thread whose stop and the next key cross', async () => {
      for (const suspend of ['thread', 'all']) {
        const client = await startTurns('races', client => turnPoints(client, { line: turn('RACES'), ...mode({ suspend }) })), { threadId } = await client.stop();
        // Resume was pressed before the client knew of this breakpoint: it stays, and is told again.
        client.adapter.stops--; const resumed = run(client, threadId); client.adapter.stops++; await resumed; await client.stop(5000); assert.equal(await client.value(threadId, 'round'), '0');
        // And here about when the step ends.
        for (let i = 0; i < 12; i++) {
          const step = client.request('next', { threadId }), end = performance.now() + 2.6 + i / 5; while (performance.now() < end); await Promise.all([step, run(client, threadId)]); await new Promise(done => setTimeout(done, 40));
          const told = () => client.messages.findLastIndex(({ event, type, command }) => event === 'stopped' || type === 'response' && ['next', 'continue'].includes(command)), stops = at => client.messages[at].event === 'stopped';
          const before = told(), stands = (await client.frames(threadId)).length > 0; if (before === told()) assert.equal(stands, stops(before), `round ${i}`);
          client.read = told() + 1; if (stops(client.read - 1)) await run(client, threadId); await client.stop();
        }
        client.adapter.dispose();
      }
    });

    await t.test('a step into one of several methods leaves the stops of other threads alone, and ends at a breakpoint', async () => {
      for (const isInWay of [false, true]) {
        const client = await startTurns('smart', client => turnPoints(client, { line: turn('SMART') }, { line: turn('LATE') }, ...isInWay ? [{ line: turn('PASS') }] : [])), { threadId } = await client.stop(), { targets } = await client.request('stepInTargets', { frameId: (await client.frames(threadId))[0].id });
        await client.request('stepIn', { threadId, targetId: targets.find(({ label }) => label.startsWith('deep(')).id }); const step = await client.stop(); assert.deepEqual([step.threadId, step.reason], [threadId, isInWay ? 'breakpoint' : 'step']);
        await pause(); assert.equal(client.stops(), 2); assert.equal((await client.frames(threadId))[0].line, turn(isInWay ? 'PASS' : 'DEEP')); await run(client, threadId);
        const late = await client.stop(); assert.equal(await stopName(client, late), 'Thread [second]'); assert.equal((await client.frames(late.threadId))[0]?.line, turn('LATE')); await run(client, late.threadId); await client.end();
      }
    });

    await t.test('a thread that stands alone does so too when it was forced to the cursor', async () => {
      const client = await startTurns('steps', client => turnPoints(client, { line: turn('EARLY'), ...mode({ suspend: 'thread' }) })), { threadId } = await client.stop();
      await client.request('rocketbrain/forceRunToCursor', { threadId, uri: pathToFileURL(turnFile).href, line: turn('NAP') }); const { reason, allThreadsStopped } = await client.stop(); assert.deepEqual([reason, allThreadsStopped], ['goto', false]); client.adapter.dispose();
    });

    await t.test('a thread pauses beside a breakpoint that does not stop', async () => {
      for (const action of [mode({ suspend: 'none' }), mode({ suspend: 'none', log: 'ticks' }), { condition: 'never()' }]) {
        const client = await startTurns('busy', client => turnPoints(client, { line: turn('BUSY'), ...action })), threadId = await until(async () => (await client.request('threads')).threads.find(({ name }) => name === 'Thread [main]')?.id, 60000); await pause();
        for (let i = 0; i < 3; i++) { await client.request('pause', { threadId }); const stop = await client.stop(5000); assert.deepEqual([stop.threadId, stop.reason, stop.allThreadsStopped], [threadId, 'pause', true]); assert.match((await client.frames(threadId))[0].name, /busy/u); assert.equal(await client.value(threadId, 'open'), 'false'); await run(client, threadId); }
        assert.equal(client.stops(), 3); client.adapter.dispose();
      }
    });

    await t.test('a breakpoint that is removed while a thread comes to it lets the program go on', async () => {
      const point = { line: turn('BUSY'), ...mode({ suspend: 'none' }) }, client = await startTurns('busy', client => turnPoints(client, point));
      for (let i = 0; i < 12; i++) { await turnPoints(client); await turnPoints(client, point); }
      await turnPoints(client, { line: turn('BUSY') }); const { threadId } = await client.stop(8000); assert.equal((await client.frames(threadId))[0].line, turn('BUSY'));
      client.adapter.dispose();
    });

    await t.test('what stops nothing does not stop the program either while it is only just set or removed', async () => {
      const none = mode({ suspend: 'none' }), client = await startTurns('tumbles', async () => {});
      for (const [kind, rounds, set] of [
        ['line', 25, on => turnPoints(client, ...on ? [{ line: turn('TUMBLE'), ...none }] : [])],
        ['field', 4, on => client.request('setDataBreakpoints', { breakpoints: on ? [{ dataId: 'fixture.TurnFixture#turned', accessType: 'write', ...none }] : [] })],
        ['method', 4, on => client.request('setFunctionBreakpoints', { breakpoints: on ? [{ name: 'fixture.TurnFixture#tumble', ...none }] : [] })],
        ['exception', 6, on => { client.actions = on ? { '': none } : {}; return client.request('setExceptionBreakpoints', { filters: on ? ['caught', 'uncaught'] : [] }); }]
      ]) {
        for (let i = 0; i < rounds && !client.stops(); i++) await Promise.all(Array.from({ length: 20 }, (_, at) => set(at % 2 === 0)));
        await pause(); assert.equal(client.stops(), 0, kind);
      }
      client.adapter.dispose();
    });

    await t.test('nothing is told of a program that has ended', async () => {
      const client = await startTurns('ends', client => turnPoints(client, { line: turn('ENDS') }, { line: turn('LATE'), ...mode({ suspend: 'thread' }) })), { threadId } = await client.stop();
      await client.request('next', { threadId }); await client.stop(); await client.request('next', { threadId }); await client.end(); await new Promise(done => setTimeout(done, 1200));
      assert.deepEqual(client.messages.filter(({ event }) => ['stopped', 'terminated'].includes(event)).map(({ event }) => event), ['stopped', 'stopped', 'terminated']);
    });

    await t.test('the message, the stack trace and the expression are logged in any combination, also without a stop', async () => {
      const told = [
        [{ suspend: 'none', hit: true }, `Breakpoint reached at ${at('GROWN', 'main')}\n`],
        [{ suspend: 'none', stack: true }, `Breakpoint reached\n\tat ${at('GROWN', 'main')}\n`],
        [{ suspend: 'none', log: 'one * 10' }, '40\n'],
        [{ suspend: 'none', hit: true, stack: true, log: '"one is " + one' }, `Breakpoint reached at ${at('GROWN', 'main')}\n\tat ${at('GROWN', 'main')}\none is 4\n`],
        [{ suspend: 'none', log: 'say("from the breakpoint")' }, ''],
        [{ suspend: 'none' }, '']
      ];
      for (const [action, text] of told) {
        const client = await start(1, client => points(client, { line: line('GROWN'), ...mode(action) })); await client.end();
        assert.equal(client.logged(), text, JSON.stringify(action)); assert.equal(client.stops(), 0);
        if (action.log?.startsWith('say')) assert.match(client.text('stdout'), /^from the breakpoint\ngrown 4\n/u);
      }
      const client = await start(1, client => points(client, { line: line('GROWN'), ...mode({ suspend: 'all', hit: true, log: 'missing + 1' }) })), { threadId } = await client.stop();
      assert.match(client.logged(), /^Breakpoint reached at [^\n]+\nUnable to evaluate missing \+ 1: [^\n]*missing/u); await run(client, threadId); await client.end();
    });

    await t.test('a step goes on over breakpoints that do not stop', async () => {
      const client = await start(1, client => points(client, { line: line('MAIN') }, { line: line('GROW'), ...mode({ suspend: 'none', log: 'by' }) })), { threadId } = await client.stop();
      for (const [mark, text] of [['CALL', ''], ['AGAIN', '1\n'], ['GROWN', '1\n2\n']]) {
        await client.request('next', { threadId }); assert.equal((await client.stop()).reason, 'step'); assert.equal((await client.frames(threadId))[0].line, line(mark)); assert.equal(client.logged(), text);
      }
      await run(client, threadId); await client.end();
      const other = await start(1, client => points(client, { line: line('AGAIN') }, { line: line('GROW'), condition: 'by > 100' })), stopped = await other.stop();
      await other.request('next', { threadId: stopped.threadId }); assert.equal((await other.stop()).reason, 'step'); assert.equal((await other.frames(stopped.threadId))[0].line, line('GROWN'));
      await run(other, stopped.threadId); await other.end();
    });

    await t.test('conditions decide before anything is logged, and one that is to go after the first hit goes', async () => {
      const client = await start(40, client => points(client, { line: line('LOOP'), condition: 'i % 10 == 3', ...mode({ suspend: 'none', log: 'i' }) }, { line: line('GROW'), ...mode({ suspend: 'none', hit: true, once: true }) }));
      await client.end(); assert.equal(client.logged(), `Breakpoint reached at ${at('GROW', 'grow')}\n3\n13\n23\n33\n`);
      const removed = client => client.messages.filter(message => message.event === 'breakpoint' && message.body.reason === 'removed').length; assert.equal(removed(client), 1);
      const stopping = await start(5, client => points(client, { line: line('LOOP'), ...mode({ suspend: 'all', once: true }) })), { threadId } = await stopping.stop();
      assert.equal(removed(stopping), 1); await run(stopping, threadId); await stopping.end(); assert.equal(stopping.stops(), 1);
    });

    await t.test('a line without code is told apart from one whose class is not loaded yet', async () => {
      let known; const client = await start(1, async client => { known = (await points(client, { line: line('MAIN') }, { line: line('MAIN') - 21 }, { line: lines.length })).breakpoints; });
      assert.deepEqual(known.map(({ message }) => message), ['', ...Array(2).fill('No executable code found at this line')]); assert.deepEqual(known.slice(1).map(({ verified }) => verified), [false, false]);
      const { threadId } = await client.stop(); await run(client, threadId); await client.end();
    });

    await t.test('field, method and exception breakpoints do the same', async () => {
      const client = await start(1, async client => {
        await points(client, { line: line('END') });
        const { breakpoints } = await client.request('setDataBreakpoints', { breakpoints: [{ dataId: 'fixture.ActionFixture#total', accessType: 'write', ...mode({ suspend: 'none', hit: true }) }] }); assert.equal(breakpoints.length, 1);
        await client.request('setFunctionBreakpoints', { breakpoints: [{ name: 'fixture.ActionFixture#loop', ...mode({ suspend: 'thread', log: 'rounds' }) }] });
        client.actions = { 'java.lang.IllegalStateException': mode({ suspend: 'none' }) };
        await client.request('setExceptionBreakpoints', { filters: ['caught', 'uncaught'] });
      });
      const { threadId, ...stop } = await client.stop(); assert.equal(stop.allThreadsStopped, false); assert.equal((await client.frames(threadId))[0].name.split('(')[0], 'ActionFixture.loop');
      assert.match(client.logged(), /^(?:Breakpoint reached at fixture\.ActionFixture\.(?:<init>|grow)\(ActionFixture\.java:\d+\)\n)+1\n$/u);
      await client.request(EXCEPTION_ACTIONS_REQUEST, { 'java.lang.IllegalStateException': mode({ suspend: 'none', hit: true }) });
      await run(client, threadId); let seen = await client.stop();
      // Exceptions of the start of the Java machine are caught too; the one with an action of its own must not stop.
      for (let i = 0; i < 20 && seen.reason === 'exception'; i++) { assert.doesNotMatch(JSON.stringify(seen), /IllegalState/u); await run(client, seen.threadId); seen = await client.stop(); }
      assert.equal((await client.frames(seen.threadId))[0].line, line('END')); assert.match(client.logged(), /Breakpoint reached at fixture\.ActionFixture\.main\(ActionFixture\.java:31\)\n$/u);
      await run(client, seen.threadId); await client.end();
    });

    await t.test('of several exception breakpoints that are meant by one exception each does its part', async () => {
      const none = told => mode({ suspend: 'none', ...told }), all = mode({ suspend: 'all' }), reached = `Breakpoint reached at ${at('END', 'main').replace(line('END'), line('END') - 1)}\n`;
      for (const [actions, isStopped, text] of [
        [{ '': none(), 'java.lang.RuntimeException': none({ hit: true }), 'java.lang.IllegalStateException': all }, true, reached],
        [{ '': none(), 'java.lang.RuntimeException': all, 'java.lang.IllegalStateException': none({ log: '"seen"' }) }, true, 'seen\n'],
        [{ '': none(), 'java.lang.RuntimeException': { ...all, condition: '1 > 2' }, 'java.lang.IllegalStateException': none({ hit: true }) }, false, reached]
      ]) {
        const client = await start(1, async client => { client.actions = actions; await client.request('setExceptionBreakpoints', { filters: ['caught', 'uncaught'] }); });
        if (isStopped) { const { threadId, reason } = await client.stop(); assert.equal(reason, 'exception'); await run(client, threadId); }
        await client.end(); assert.deepEqual([client.stops(), client.logged()], [isStopped ? 1 : 0, text]);
      }
    });
  } finally {
    for (const client of clients) client.adapter.dispose();
    await lsp.close();
  }
});
