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
  '    static volatile boolean go;',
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
  '        else own();',
  '        nap(300); say("end");',
  '    }',
  '}'
];
// The frame of the first thread could be dropped, that of the second one sleeps and is out of date after the change.
const swapped = price => ['package fixture;', 'class SwapFixture {', '    static volatile boolean stay = true;', `    static int price() { return ${price}; }`,
  '    static void order(int number) {', '        TurnFixture.say("order " + number + " begins");', '        while (stay) Thread.onSpinWait();', '        TurnFixture.say("order " + number + ", price " + price());', '    }',
  '    static void poll() {', '        while (stay) TurnFixture.nap(5);', `        TurnFixture.say("poll ${price}");`, '    }', '}'].join('\n');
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
  async stop() {
    const index = await until(() => { const found = this.messages.findIndex((message, index) => index >= (this.read || 0) && message.event === 'stopped'); return found >= 0 && { found }; }, 60000);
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

test('a breakpoint stops the program, its thread or nothing, and logs each part that was asked for', { skip: !runtimeConfig, timeout: 400000 }, async t => {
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

    await t.test('changed code leaves the threads alone that stand only because the program does', async () => {
      const client = await startTurns('swap', client => turnPoints(client, { line: turn('HERE') })), { threadId } = await client.stop();
      await fs.writeFile(swapFile, swapped(2)); lsp.notify('workspace/didChangeWatchedFiles', { changes: [{ uri: pathToFileURL(swapFile).href, type: 2 }] });
      // The engine hears of the file in its own time, so the first build may be one without it.
      const { changedClasses, errorMessage } = await until(async () => { await command('vscode.java.buildWorkspace', JSON.stringify({ mainClass, projectName, isFullBuild: false })); const answer = await client.request('redefineClasses'); return answer.changedClasses.length && answer; }, 30000);
      assert.deepEqual([changedClasses, errorMessage], [['fixture.SwapFixture'], undefined]); await pause(); assert.equal(client.stops(), 1);
      await run(client, threadId); await client.end(); assert.deepEqual(client.text('stdout').trim().split('\n').sort(), ['end', 'here', 'order 1 begins', 'order 1, price 2', 'poll 1']);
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
