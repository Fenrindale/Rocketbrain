'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { EventEmitter } = require('node:events');
const { JavaDebugAdapter } = require('../src/java/debug-adapter');
const { REQUEST, ProgramConsole, threadDump } = require('../src/java/debug-console');
const { commandText, debugAddress, interrupt, marked, plainConsoleText, programEnvironment } = require('../src/java/debug-process');

const frame = message => { const body = Buffer.from(JSON.stringify(message)); return Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`), body]); };
const until = async (check, what) => {
  for (let i = 0; i < 400; i++) { const value = check(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 25)); }
  throw Error(`Timed out: ${what}`);
};

// An engine that asks for a terminal at `launch` and tells the end of the program it was given.
async function engine(t, args) {
  const received = [], sockets = new Set();
  const server = net.createServer(socket => {
    sockets.add(socket); socket.on('error', () => {}); socket.on('close', () => sockets.delete(socket));
    let buffer = Buffer.alloc(0), seq = 1;
    const send = message => { if (!socket.destroyed) socket.write(frame({ seq: seq++, ...message })); };
    socket.on('data', chunk => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        const end = buffer.indexOf('\r\n\r\n'); if (end < 0) return;
        const length = Number(/Content-Length: (\d+)/iu.exec(buffer.subarray(0, end))[1]);
        if (buffer.length < end + 4 + length) return;
        const message = JSON.parse(buffer.subarray(end + 4, end + 4 + length)); buffer = buffer.subarray(end + 4 + length);
        received.push(message);
        if (message.command === 'launch') { server.launch = message; send({ type: 'request', command: 'runInTerminal', arguments: { kind: 'integrated', args, cwd: process.cwd(), env: { RB_TEST: 'yes' } } }); }
        else if (message.type === 'response' && message.command === 'runInTerminal') send({ type: 'response', request_seq: server.launch.seq, command: 'launch', success: message.success, body: {} });
        else if (message.type === 'request') send({ type: 'response', request_seq: message.seq, command: message.command, success: true, body: {} });
      }
    });
    server.tell = send;
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { for (const socket of sockets) socket.destroy(); await new Promise(resolve => server.close(resolve)); });
  return { server, sockets, received, port: server.address().port };
}

async function started(t, script, extra = []) {
  const args = [process.execPath, '-e', script, ...extra], { server, sockets, received, port } = await engine(t, args);
  const vscode = { EventEmitter: class { constructor() { this.emitter = new EventEmitter(); this.event = callback => { this.emitter.on('x', callback); return { dispose() {} }; }; } fire(value) { this.emitter.emit('x', value); } dispose() { this.emitter.removeAllListeners(); } } };
  const seen = [], adapter = new JavaDebugAdapter(vscode, port, () => {}, undefined, () => {}, undefined, undefined, undefined, () => {}, 'UTF-8');
  adapter.onDidSendMessage(message => seen.push(message)); t.after(() => adapter.dispose());
  let seq = 100;
  const request = (command, values) => { adapter.handleMessage({ type: 'request', seq: ++seq, command, arguments: values }); return seq; };
  const answer = id => until(() => seen.find(message => message.type === 'response' && message.request_seq === id), `the answer of ${id}`);
  const text = (category) => seen.filter(message => message.event === 'output' && (!category || message.body.category === category)).map(message => message.body.output).join('');
  const event = name => seen.filter(message => message.event === name);
  request('launch', {});
  return { adapter, server, sockets, received, seen, request, answer, text, event, args };
}

test('the lines of a breakpoint that came together go on together, before what came after them', async t => {
  const run = await started(t, "process.stdin.once('data',()=>process.exit(0))"), send = messages => { for (const socket of run.sockets) socket.write(Buffer.concat(messages.map((message, index) => frame({ seq: 500 + index, type: 'event', ...message })))); };
  await until(() => run.event('output').length, 'the command line'); const before = run.seen.length, line = output => ({ event: 'output', body: { category: 'console', output } }), full = output => ({ event: 'output', body: { category: 'console', output, variablesReference: 0, line: 0, column: 0, type: 'output' } });
  // The engine sends the fields that a line does not use as well.
  send([line('one\n'), full('two\n'), full('three\n'), { event: 'stopped', body: { reason: 'breakpoint', threadId: 1 } }, line('four\n'), { event: 'output', body: { category: 'console', output: 'linked\n', line: 3 } }, line('five\n'), { event: 'output', body: { category: 'telemetry', output: 'x' } }, line('six\n')]);
  await until(() => run.text().includes('six'), 'the last line');
  assert.deepEqual(run.seen.slice(before).filter(message => message.type === 'event').map(({ event, body }) => event === 'output' ? body.output : event), ['one\ntwo\nthree\n', 'stopped', 'four\n', 'linked\n', 'five\n', 'x', 'six\n']);
  // Without actions the request goes on as it was; with them the engine gets both at once.
  const filters = { filters: ['caught'] }; run.request('setExceptionBreakpoints', filters); const sent = () => run.received.filter(message => message.command === 'setExceptionBreakpoints').map(message => message.arguments); await until(() => sent().length === 1, 'the filters'); assert.deepEqual(sent(), [filters]);
  run.adapter.exceptionActions = () => ({ '': { condition: 'true' } }); run.request('setExceptionBreakpoints', filters); await until(() => sent().length === 2, 'the filters'); assert.deepEqual(sent()[1], { ...filters, rocketbrainActions: { '': { condition: 'true' } } });
});

test('a request that lets the program go on says how many stops had come before it', async t => {
  const run = await started(t, "process.stdin.once('data',()=>process.exit(0))"), sent = command => run.received.filter(message => message.command === command).map(message => message.arguments);
  run.request('continue', { threadId: 1 }); await until(() => sent('continue').length, 'the first request');
  for (const threadId of [1, 2]) run.server.tell({ type: 'event', event: 'stopped', body: { reason: 'breakpoint', threadId } }); await until(() => run.event('stopped').length === 2, 'the stops');
  for (const command of ['continue', 'next', 'rocketbrain/forceStepOver', 'pause', 'stackTrace']) await run.answer(run.request(command, { threadId: 2 }));
  assert.deepEqual(sent('continue'), [{ threadId: 1, rocketbrainStops: 0 }, { threadId: 2, rocketbrainStops: 2 }]); for (const command of ['next', 'rocketbrain/forceStepOver']) assert.deepEqual(sent(command), [{ threadId: 2, rocketbrainStops: 2 }]);
  for (const command of ['pause', 'stackTrace']) assert.deepEqual(sent(command), [{ threadId: 2 }]);
});

test('the program of a session runs here, reads typed text and says how it ended', async t => {
  const run = await started(t, "process.stdout.write('ready '+process.env.RB_TEST+' 한글\\n');process.stderr.write('bad\\n');process.stdin.once('data',d=>{process.stdout.write('got '+d);process.exit(7)})");
  await until(() => run.text('stdout').includes('한글') && run.text('stderr'), 'the first text');
  assert.equal(run.text('console'), marked('command', commandText(run.args)) + '\n');
  assert.equal(run.text('stdout'), 'ready yes 한글\n'); assert.equal(run.text('stderr'), 'bad\n');
  assert.equal(run.event('process')[0].body.systemProcessId > 0, true);
  assert.equal((await run.answer(run.request(REQUEST, { action: 'state' }))).body.running, true);
  assert.equal((await run.answer(run.request(REQUEST, { action: 'input', text: 'abc\n' }))).success, true);
  await until(() => run.event('terminated').length, 'the end');
  const said = run.seen.filter(message => message.type === 'event').map(message => message.event);
  assert.equal(said.at(-1), 'terminated', 'the end comes after the last text'); assert.equal(run.event('terminated').length, 1);
  assert.equal(run.event('exited')[0].body.exitCode, 7);
  assert.equal(plainConsoleText(run.text('stdout')), 'ready yes 한글\nabc\ngot abc\n');
  assert.match(run.text('console'), /\n\nProcess finished with exit code 7\n$/u);
  const late = await run.answer(run.request(REQUEST, { action: 'input', text: 'x' }));
  assert.equal(late.success, false); assert.equal(late.message, 'The program has ended.');
});

test('a debugged program tells its connection, and the engine\'s own end waits for the last text', async t => {
  const run = await started(t, "setTimeout(()=>{process.stdout.write('last\\n')},700)", ['--', '-agentlib:jdwp=transport=dt_socket,server=n,suspend=y,address=localhost:50123']);
  await until(() => run.event('process').length, 'the program');
  await until(() => run.text('console').includes('Connected'), 'the connection');
  run.server.tell({ type: 'event', event: 'terminated', body: {} });
  await until(() => run.event('terminated').length, 'the end');
  assert.equal(run.text('stdout'), 'last\n');
  const console = run.text('console').split('\n').slice(1).join('\n');
  assert.equal(console, "Connected to the target VM, address: '127.0.0.1:50123', transport: 'socket'\n" +
    "Disconnected from the target VM, address: '127.0.0.1:50123', transport: 'socket'\n\nProcess finished with exit code 0\n");
  assert.equal(run.event('terminated').length, 1);
});

test('disconnecting ends the program before the answer', async t => {
  const run = await started(t, 'setInterval(()=>{},1000)');
  await until(() => run.event('process').length, 'the program');
  const pid = run.event('process')[0].body.systemProcessId, done = await run.answer(run.request('disconnect', { terminateDebuggee: true }));
  assert.equal(done.success, true); assert.throws(() => process.kill(pid, 0));
  assert.match(run.text('console'), /Process finished with exit code \d+\n$/u);
});

// The same without processes: what is asked of a program and of the engine, in order.
function scripted({ address } = {}) {
  const log = [], sent = [], timers = new Map(); let timer = 0, handlers;
  const program = { args: ['java'], pid: 41, address, finished: false, started: async () => 41, input: text => { log.push(`input ${text}`); return true; },
    endInput: () => log.push('end'), stop: async () => { log.push(program.stopping ? 'kill' : 'soft'); program.stopping = true; }, kill: () => log.push('kill') };
  const console = new ProgramConsole({ encoding: 'UTF-8', send: message => sent.push(message), write: message => log.push(message), done: () => log.push('done'),
    start: options => { handlers = options; return program; }, dump: async (java, pid) => `${java} ${pid}`,
    setTimer: (run, wait) => { timers.set(++timer, { run, wait }); return timer; }, clearTimer: id => timers.delete(id) });
  const close = code => { program.finished = true; handlers.closed(code); };
  return { console, log, sent, timers, program, close };
}

test('a paused program is let go before it is asked to stop', async () => {
  const { console, log, sent, close } = scripted({ address: '127.0.0.1:5' });
  console.fromEngine({ type: 'request', seq: 3, command: 'runInTerminal', arguments: { args: ['java'] } });
  await Promise.resolve(); await Promise.resolve();
  assert.deepEqual(log.shift(), { type: 'response', seq: 0, request_seq: 3, command: 'runInTerminal', success: true, body: { processId: 41 } });
  assert.equal(console.fromClient({ type: 'request', seq: 9, command: REQUEST, arguments: { action: 'stop' } }), true);
  const detach = log.shift(); assert.equal(detach.command, 'disconnect'); assert.equal(detach.arguments.terminateDebuggee, false);
  assert.equal(log.shift(), 'soft');
  assert.equal(console.fromEngine({ type: 'response', request_seq: detach.seq, command: 'disconnect', success: true }), undefined, 'the editor never asked');
  assert.equal(console.fromEngine({ type: 'event', event: 'terminated' }), undefined, 'the program still ends');
  close(130);
  assert.deepEqual(sent.filter(message => message.type === 'event').map(message => message.event).slice(-2), ['exited', 'terminated']);
  assert.equal(console.fromClient({ type: 'request', seq: 12, command: 'disconnect', arguments: { terminateDebuggee: true } }), true);
  assert.equal(sent.at(-1).request_seq, 12); assert.equal(log.at(-1), 'done');
});

test('a debugged program can be ended at once, without its shutdown hooks', async () => {
  for (const [address, kills, expected] of [['127.0.0.1:5', true, ['kill']], ['127.0.0.1:5', false, ['disconnect', 'soft']], [undefined, true, ['soft']]]) {
    const { console, log } = scripted({ address }); console.kills = () => kills; console.fromEngine({ type: 'request', seq: 3, command: 'runInTerminal', arguments: { args: ['java'] } }); await Promise.resolve(); await Promise.resolve(); log.length = 0;
    console.fromClient({ type: 'request', seq: 9, command: REQUEST, arguments: { action: 'stop' } }); assert.deepEqual(log.map(item => item.command ?? item), expected, `${address} ${kills}`);
  }
});

test('a program that is let go stays, and nothing of it is told any more', () => {
  const sent = [], written = []; let finish, killed = 0;
  const program = { address: '127.0.0.1:1', args: ['java'], finished: false, started: () => Promise.resolve(7), kill: () => { killed++; } };
  const box = new ProgramConsole({ send: message => sent.push(message), write: message => written.push(message), done: () => {}, start: options => { finish = options; return program; } });
  box.fromEngine({ type: 'request', seq: 1, command: 'runInTerminal', arguments: { args: ['java'] } });
  const told = sent.length;
  assert.equal(box.fromClient({ type: 'request', seq: 2, command: 'disconnect', arguments: { terminateDebuggee: false } }), false, 'the engine lets go of it');
  finish.output('stdout', 'later\n'); finish.closed(0);
  assert.equal(sent.length, told);
  assert.equal(box.engineClosed(), false, 'this side is not needed any more');
  box.dispose();
  assert.equal(killed, 0);
});

test('a second stop, an unanswered one and unknown requests', async () => {
  const { console, log, sent, timers } = scripted();
  console.fromEngine({ type: 'request', seq: 3, command: 'runInTerminal', arguments: { args: ['java'] } });
  await Promise.resolve(); await Promise.resolve(); log.length = 0;
  for (let i = 0; i < 2; i++) console.fromClient({ type: 'request', seq: 20 + i, command: REQUEST, arguments: { action: 'stop' } });
  assert.deepEqual(log, ['soft', 'kill']);
  assert.equal(console.fromClient({ type: 'request', seq: 30, command: 'disconnect', arguments: {} }), true);
  [...timers.values()].find(value => value.wait < 2000).run();
  assert.equal(log.at(-1), 'kill');
  console.fromClient({ type: 'request', seq: 31, command: REQUEST, arguments: { action: 'dump' } });
  console.fromClient({ type: 'request', seq: 32, command: REQUEST, arguments: { action: 'other' } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sent.find(message => message.request_seq === 31).body.text, 'java 41');
  assert.equal(sent.find(message => message.request_seq === 32).success, false);
  assert.equal(console.fromClient({ type: 'request', seq: 33, command: 'threads' }), false);
  assert.equal(console.fromClient({ type: 'request', seq: 34, command: 'disconnect', arguments: { terminateDebuggee: false } }), false);
});

test('the command line, the address and the environment of a program', async () => {
  assert.equal(commandText(['C:\\Program Files\\java.exe', '-Da=b', '']), '"C:\\Program Files\\java.exe" -Da=b ""');
  assert.equal(debugAddress(['-agentlib:jdwp=transport=dt_socket,server=n,suspend=y,address=localhost:81']), '127.0.0.1:81');
  assert.equal(debugAddress(['-Dx=address=5']), undefined);
  assert.deepEqual(programEnvironment({ A: '2', B: null }, { A: '1', B: '1', C: '3', ELECTRON_RUN_AS_NODE: '1', VSCODE_PID: '4' }), { A: '2', C: '3' });
  const runs = [], dump = await threadDump('/jdk/bin/java', 9, { exists: file => /jstack$/u.test(file), run: (file, args, options, done) => { runs.push([file.replaceAll('\\', '/'), args]); done(null, 'threads'); } });
  assert.equal(dump, 'threads'); assert.deepEqual(runs, [['/jdk/bin/jstack', ['-l', '9']]]);
  await assert.rejects(threadDump('/jdk/bin/java', 9, { exists: () => false }), /no jcmd/u);
  const signals = []; assert.equal(await interrupt(5, { platform: 'linux', kill: (pid, name) => signals.push([pid, name]) }), true);
  assert.deepEqual(signals, [[5, 'SIGINT']]); assert.equal(await interrupt(0), false);
});
