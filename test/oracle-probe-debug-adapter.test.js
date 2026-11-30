'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { makeOracleProbeAdapter } = require('../src/db/oracle-debug/probe-debug-adapter');

const source = 'PROCEDURE OBSERVE IS\nBEGIN\n  NULL;\nEND;\n';
const routine = { owner: 'FIXTURE', type: 'PROCEDURE', name: 'OBSERVE',
  sourceHash: createHash('sha256').update(source).digest('hex') };
const stopped = location => ({ kind: 'paused', reason: 'reason_line', location: { ...routine, line: 3, ...location } });

function setup(override = {}, config = {}) {
  const observed = [], calls = [];
  const vscode = { EventEmitter: class {
    event = listener => { this.listener = listener; };
    fire(packet) { this.listener(packet); }
    dispose() {}
  } };
  const probe = {
    async start(...args) { calls.push(['launch', ...args]); return stopped(); },
    async step(action) { calls.push([action]); return stopped(); },
    async setBreakpoint(line) { calls.push(['set', line]); return { id: 7, line }; },
    async removeBreakpoint(line) { calls.push(['remove', line]); return true; },
    async readScalar(name) { calls.push(['value', name]); return { kind: 'value', value: '735' }; },
    async stop() { calls.push(['stop']); },
    ...override
  };
  const adapter = makeOracleProbeAdapter(vscode, probe, { routine, source, arguments: [], variables: ['VALUE'], ...config });
  adapter.onDidSendMessage(packet => observed.push(packet));
  let seq = 0;
  const send = (command, args) => {
    adapter.handleMessage({ seq: ++seq, type: 'request', command, arguments: args });
    return seq;
  };
  const settled = () => new Promise(resolve => setImmediate(resolve));
  const answer = id => observed.find(packet => packet.request_seq === id);
  const latestEvent = id => observed.filter(packet => packet.event === id).at(-1)?.body;
  async function start() {
    send('initialize');
    const request = send('launch');
    await settled();
    assert(observed.some(packet => packet.event === 'initialized'));
    assert.equal(answer(request), undefined);
    return request;
  }
  return { adapter, observed, calls, send, settled, answer, latestEvent, start };
}

test('Oracle adapter configures a live frame before acknowledging launch and exposes only current scalars', async () => {
  const run = setup();
  const launch = await run.start();
  const wrong = run.send('setBreakpoints', { source: { path: '/foreign.sql' }, breakpoints: [{ line: 3 }] });
  const configured = run.send('setBreakpoints', { source: { sourceReference: 1 }, breakpoints: [{ line: 3 }, { line: 4, condition: 'X = 1' }] });
  await run.settled();
  assert.equal(run.answer(wrong).body.breakpoints[0].verified, false);
  assert.deepEqual(run.answer(configured).body.breakpoints.map(item => item.verified), [true, false]);
  const done = run.send('configurationDone');
  await run.settled();
  assert(run.answer(done).seq < run.answer(launch).seq);
  const stack = run.send('stackTrace', { threadId: 1 });
  await run.settled();
  const [{ id, source: visible }] = run.answer(stack).body.stackFrames;
  assert.equal(visible.name, 'OBSERVE.sql');
  const scopes = run.send('scopes', { frameId: id });
  await run.settled();
  const vars = run.send('variables', { variablesReference: run.answer(scopes).body.scopes[0].variablesReference });
  const injection = run.send('evaluate', { frameId: id, expression: 'VALUE+8' });
  await run.settled();
  assert.equal(run.answer(vars).body.variables[0].value, '735');
  assert.equal(run.answer(injection).success, false);
  assert.deepEqual(run.calls.slice(1), [['set', 3], ['value', 'VALUE']]);
  run.adapter.dispose();
});

test('stepping invalidates old frame ids, withholds foreign source, and closes only the owned probe once', async () => {
  const run = setup({
    async step(action) {
      assert.equal(action, 'stepInto');
      return stopped({ owner: 'OTHER', name: 'PRIVATE_FRAME' });
    }
  });
  await run.start();
  run.send('configurationDone');
  await run.settled();
  const before = run.send('stackTrace', { threadId: 1 });
  await run.settled();
  const [{ id }] = run.answer(before).body.stackFrames;
  const advance = run.send('stepIn', { threadId: 1 });
  await run.settled();
  assert.equal(run.answer(advance).success, true);
  const stale = run.send('evaluate', { frameId: id, expression: 'VALUE' });
  const after = run.send('stackTrace', { threadId: 1 });
  await run.settled();
  assert.equal(run.answer(stale).success, false);
  assert.notEqual(run.answer(after).body.stackFrames[0].id, id);
  assert.equal(run.answer(after).body.stackFrames[0].source, undefined);
  run.send('terminate');
  run.send('disconnect');
  await run.settled();
  assert.equal(run.calls.filter(([call]) => call === 'stop').length, 1);
  assert.equal(run.observed.filter(packet => packet.event === 'terminated').length, 1);
});

test('adapter rejects mismatched displayed source before starting Oracle Probe', () => {
  const vscode = { EventEmitter: class { dispose() {} } };
  assert.throws(() => makeOracleProbeAdapter(vscode, {}, { routine, source: source + 'ALTERED' }), /Invalid captured/);
});
