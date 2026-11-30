'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { OracleProbeSession } = require('../src/db/oracle-debug/probe-session');

const origin = Object.freeze({ id: 'oracle-fixture', revision: 'r1', service: 'FREEPDB1', container: 'FREEPDB1', database: 'FREE', owner: 'APP' });
const routine = Object.freeze({ owner: 'APP', name: 'CALCULATE', type: 'FUNCTION', sourceHash: 'a'.repeat(64) });
const numeric = value => ({ type: 'NUMBER', value });
const ok = Object.freeze({ status: 'success' });
const event = (reason, details) => ({ status: 'success', reason, terminated: false, ...details });

function latch() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function fixture(overrides = {}) {
  const calls = [];
  const targetResult = latch();
  const synchronized = latch();
  const effects = (label, fn = () => undefined) => (...args) => {
    const deadline = args.pop();
    assert.ok(deadline?.signal instanceof AbortSignal);
    assert.ok(Number.isInteger(deadline?.timeoutMs));
    calls.push([label, ...args]);
    return fn(...args, deadline);
  };
  const identity = session => ({ dialect: 'oracle', service: origin.service, container: origin.container, database: origin.database,
    instance: '1', user: origin.owner, session });
  const target = {
    identity: identity('101'),
    prepareRoutine: effects('target.prepareRoutine'),
    initialize: effects('target.initialize', () => 'opaque-probe-identifier'),
    configureTimeout: effects('target.configureTimeout'),
    arm: effects('target.arm'),
    callRoutine: effects('target.callRoutine', () => targetResult.promise),
    cancelRoutine: effects('target.cancelRoutine', () => targetResult.reject(new Error('pinned statement cancelled'))),
    rollback: effects('target.rollback'),
    abort: effects('target.abort'),
    close: effects('target.close'),
    ...overrides.target
  };
  const controller = {
    identity: identity('102'),
    inspectSource: effects('controller.inspectSource', () => ({ sourceHash: routine.sourceHash, debuggable: true })),
    configureTimeout: effects('controller.configureTimeout'),
    attach: effects('controller.attach'),
    targetRunning: effects('controller.targetRunning', () => true),
    synchronize: effects('controller.synchronize', () => {
      synchronized.resolve();
      return event('reason_interpreter_starting');
    }),
    advance: effects('controller.advance', flag => {
      if (flag === 'abort_execution') {
        targetResult.reject(new Error('Oracle Probe aborted the target'));
        return event('reason_knl_exit', { terminated: true });
      }
      if (flag === 'none') {
        targetResult.resolve(numeric('42'));
        return event('reason_exit', { terminated: true });
      }
      return event('reason_breakpoint', { line: 8, program: routine, stackDepth: 2, breakpointId: 1 });
    }),
    lineMap: effects('controller.lineMap', () => ({ ...ok, bits: new Uint8Array([1 << 3, 1]) })),
    setBreakpoint: effects('controller.setBreakpoint', (_routine, line) => ({ ...ok, id: line === 8 ? 1 : 2 })),
    deleteBreakpoint: effects('controller.deleteBreakpoint', () => ok),
    setBreakpointEnabled: effects('controller.setBreakpointEnabled', () => ok),
    getValue: effects('controller.getValue', name => {
      if (name === 'EMPTY_TEXT') return { ...ok, value: null };
      const status = { NOTHING: 'error_nullvalue', MISSING: 'error_no_such_object', ITEMS: 'error_indexed_table' }[name];
      return status ? { status } : { ...ok, value: '42' };
    }),
    detach: effects('controller.detach'),
    rollback: effects('controller.rollback'),
    abort: effects('controller.abort'),
    close: effects('controller.close'),
    ...overrides.controller
  };
  const transport = {
    openTarget: effects('transport.openTarget', () => target),
    openController: effects('transport.openController', () => controller),
    ...overrides.transport
  };
  return { calls, target, controller, transport, targetResult, synchronized, effects,
    session: new OracleProbeSession(transport, origin, overrides.options) };
}

test('Oracle Probe pauses at synchronization, applies exact breakpoints, steps, reads scalars and finishes', async () => {
  const { session, calls } = fixture();
  const start = await session.start(routine, [numeric('10'), { type: 'VARCHAR2', value: null }]);
  assert.deepEqual(start, { kind: 'paused', reason: 'reason_interpreter_starting', location: null, stackDepth: null, breakpointId: null });
  assert.deepEqual(calls, [
    ['transport.openTarget', origin], ['transport.openController', origin], ['controller.inspectSource', routine],
    ['target.prepareRoutine', routine, [numeric('10'), { type: 'VARCHAR2', value: null }]],
    ['target.initialize'], ['target.configureTimeout', 60], ['controller.configureTimeout', 60],
    ['controller.attach', 'opaque-probe-identifier'], ['target.arm'], ['target.callRoutine'], ['controller.synchronize']
  ]);
  await assert.rejects(session.setBreakpoint(7), { code: 'invalid-line' });
  assert.deepEqual(await session.setBreakpoint(8), { id: 1, line: 8 });
  assert.deepEqual(await session.setBreakpoint(8), { id: 1, line: 8 });
  assert.deepEqual(await session.setBreakpoint(3), { id: 2, line: 3 });
  assert.equal(await session.removeBreakpoint(99), false);
  assert.equal(await session.removeBreakpoint(3), true);
  const entered = await session.step('stepInto');
  assert.deepEqual(entered, { kind: 'paused', reason: 'reason_breakpoint', location: { owner: 'APP', name: 'CALCULATE', type: 'FUNCTION', line: 8 },
    stackDepth: 2, breakpointId: 1 });
  assert.deepEqual(await session.readScalar('answer'), { kind: 'value', value: '42' });
  assert.deepEqual(await session.readScalar('NOTHING'), { kind: 'null' });
  assert.deepEqual(await session.readScalar('EMPTY_TEXT'), { kind: 'null' });
  assert.deepEqual(await session.readScalar('MISSING'), { kind: 'missing' });
  assert.deepEqual(await session.readScalar('ITEMS'), { kind: 'unavailable' });
  await assert.rejects(session.readScalar('now()'), { code: 'invalid-variable' });
  await assert.rejects(session.readScalar('answer', 1), { code: 'invalid-frame' });
  await session.step('stepOver');
  await session.step('stepOut');
  assert.deepEqual(await session.step('resume'), { kind: 'finished', value: numeric('42'), cleanup: { complete: true, issues: [] } });
  assert.equal(session.phase, 'closed');
  assert.deepEqual(calls.filter(([name]) => name === 'controller.advance'), [
    ['controller.advance', 'break_any_call'], ['controller.advance', 'break_next_line'],
    ['controller.advance', 'break_any_return'], ['controller.advance', 'none']
  ]);
  assert.deepEqual(calls.filter(([name]) => name === 'controller.setBreakpoint' || name === 'controller.deleteBreakpoint'), [
    ['controller.setBreakpoint', routine, 8], ['controller.setBreakpoint', routine, 3], ['controller.deleteBreakpoint', 2]
  ]);
  assert.deepEqual(calls.slice(-5), [
    ['target.rollback'], ['target.close'], ['controller.detach'], ['controller.rollback'], ['controller.close']
  ]);
});

test('forced step over switches only its ordinary breakpoint ids and restores them before reporting pause', async () => {
  const { session, controller, calls, effects } = fixture();
  const normalAdvance = controller.advance;
  controller.advance = effects('controller.advance', (flag, deadline) => flag === 'break_next_line'
    ? event('reason_line', { program: routine, line: 8 }) : normalAdvance(flag, deadline));
  await session.start(routine);
  try {
    const a = await session.setBreakpoint(3);
    const b = await session.setBreakpoint(8);
    const stopped = await session.forceStepOver();
    assert.equal(stopped.reason, 'reason_line');
    assert.deepEqual(calls.slice(-5), [
      ['controller.setBreakpointEnabled', a.id, false], ['controller.setBreakpointEnabled', b.id, false],
      ['controller.advance', 'break_next_line'], ['controller.setBreakpointEnabled', a.id, true], ['controller.setBreakpointEnabled', b.id, true]
    ]);
    assert.equal(await session.setBreakpoint(8), b);
  } finally { await session.stop(); }
});

test('Oracle attachment claims only the same already invoked target and checks Oracle liveness', async () => {
  const { session, calls } = fixture();
  const pending = await session.startForAttach(routine, [numeric('17')]);
  assert.equal(session.phase, 'awaiting-attach');
  assert.ok(pending.expiresAt > Date.now());
  assert.deepEqual(calls.map(([action]) => action), [
    'transport.openTarget', 'target.prepareRoutine', 'target.initialize', 'target.configureTimeout', 'target.arm', 'target.callRoutine'
  ]);
  const stopped = await session.attachStartedTarget();
  assert.equal(stopped.reason, 'reason_interpreter_starting');
  assert.deepEqual(calls.slice(-4).map(([action]) => action), [
    'controller.configureTimeout', 'controller.attach', 'controller.synchronize', 'controller.targetRunning'
  ]);
  await assert.rejects(session.attachStartedTarget(), { code: 'invalid-phase' });
  await session.stop();
  await pending.targetFinished;
});

test('an Oracle attachment without confirmed liveness cannot report a pause and cleans up both owned leases', async () => {
  const { session, controller, calls, effects } = fixture();
  controller.targetRunning = effects('controller.targetRunning', () => false);
  await session.startForAttach(routine);
  await assert.rejects(session.attachStartedTarget(), { code: 'target-ended' });
  assert.equal(session.phase, 'closed');
  assert.ok(calls.some(([action]) => action === 'controller.synchronize'));
  assert.ok(calls.some(([action]) => action === 'target.close'));
  assert.ok(calls.some(([action]) => action === 'controller.close'));
});

test('one-shot ignores stale IDs and forced skips, then deletes only the exact first hit', async () => {
  const { session, controller, calls, effects } = fixture();
  controller.advance = effects('controller.advance', flag => event(
    flag === 'break_next_line' ? 'reason_line' : 'reason_breakpoint', { program: routine, line: 8, breakpointId: 1 }));
  await session.start(routine);
  try {
    const ordinary = await session.setBreakpoint(3);
    const oneShot = await session.setTemporaryBreakpoint(8);
    await assert.rejects(session.setTemporaryBreakpoint(3), { code: 'breakpoint-conflict' });
    assert.equal((await session.forceStepOver()).temporaryBreakpoint, undefined);
    assert.deepEqual(calls.slice(-5), [
      ['controller.setBreakpointEnabled', ordinary.id, false], ['controller.setBreakpointEnabled', oneShot.id, false],
      ['controller.advance', 'break_next_line'], ['controller.setBreakpointEnabled', ordinary.id, true],
      ['controller.setBreakpointEnabled', oneShot.id, true]
    ]);
    assert.equal((await session.step('resume')).temporaryBreakpoint, oneShot);
    assert.deepEqual(calls.at(-1), ['controller.deleteBreakpoint', oneShot.id]);
    assert.equal(await session.removeTemporaryBreakpoint(8), false);
    assert.equal(await session.setBreakpoint(3), ordinary);
  } finally { await session.stop(); }
});

test('an ordinary breakpoint replaces a one-shot in-place and deletion failures close the owned debug session', async () => {
  const { session, controller, calls, effects } = fixture();
  await session.start(routine);
  const promoted = await session.setTemporaryBreakpoint(3);
  assert.equal(await session.setBreakpoint(3), promoted);
  assert.equal(await session.removeTemporaryBreakpoint(3), false);
  assert.equal(calls.filter(([name]) => name === 'controller.setBreakpoint').length, 1);
  await session.setTemporaryBreakpoint(8);
  controller.deleteBreakpoint = effects('controller.deleteBreakpoint', () => ({ status: 'error_idle_breakpt' }));
  await assert.rejects(session.step('stepInto'), { code: 'protocol' });
  assert.equal(session.phase, 'closed');
  assert.deepEqual(calls.filter(([name]) => name === 'controller.deleteBreakpoint'), [['controller.deleteBreakpoint', 1]]);
  assert.ok(calls.some(([name]) => name === 'controller.close'));
  assert.ok(calls.some(([name]) => name === 'target.close'));
});

test('forced cursor validates executable lines, removes only a private target, and preserves an existing cursor breakpoint', async () => {
  const { session, controller, calls, effects } = fixture();
  const normalAdvance = controller.advance;
  let wanted = 5;
  controller.lineMap = effects('controller.lineMap', () => ({ ...ok, bits: new Uint8Array([(1 << 3) | (1 << 5), 1]) }));
  controller.setBreakpoint = effects('controller.setBreakpoint', (_program, line) => ({ ...ok, id: line }));
  controller.advance = effects('controller.advance', (flag, deadline) => flag === 'none'
    ? event('reason_breakpoint', { program: routine, line: wanted, breakpointId: wanted }) : normalAdvance(flag, deadline));
  await session.start(routine);
  try {
    await assert.rejects(session.forceRunToCursor(4), { code: 'invalid-line' });
    assert.equal(session.phase, 'paused');
    await session.setBreakpoint(3);
    const persistent = await session.setBreakpoint(8);
    const temporary = await session.forceRunToCursor(5);
    assert.equal(temporary.location.line, 5);
    assert.equal(temporary.breakpointId, null);
    assert.equal(temporary.reason, 'reason_line');
    assert.deepEqual(calls.slice(-7), [
      ['controller.setBreakpoint', routine, 5], ['controller.setBreakpointEnabled', 3, false], ['controller.setBreakpointEnabled', 8, false],
      ['controller.advance', 'none'], ['controller.setBreakpointEnabled', 3, true], ['controller.setBreakpointEnabled', 8, true],
      ['controller.deleteBreakpoint', 5]
    ]);
    const noOp = calls.length;
    assert.equal(await session.forceRunToCursor(5), temporary);
    assert.equal(calls.length, noOp);
    wanted = 8;
    const stopped = await session.forceRunToCursor(8);
    assert.equal(stopped.breakpointId, persistent.id);
    assert.deepEqual(calls.slice(-3), [
      ['controller.setBreakpointEnabled', 3, false], ['controller.advance', 'none'], ['controller.setBreakpointEnabled', 3, true]
    ]);
    assert.equal(await session.setBreakpoint(8), persistent);
  } finally { await session.stop(); }
});

test('failed breakpoint masking restores confirmed changes before closing, and failed restoration closes the owned leases', async t => {
  for (const when of ['suppress', 'restore']) await t.test(when, async () => {
    const { session, controller, calls, effects } = fixture();
    controller.setBreakpointEnabled = effects('controller.setBreakpointEnabled', (id, enabled) =>
      (when === 'suppress' && id === 1 && !enabled || when === 'restore' && enabled) ? { status: 'error_idle_breakpt' } : ok);
    await session.start(routine);
    await session.setBreakpoint(3);
    await session.setBreakpoint(8);
    await assert.rejects(session.forceStepOver(), { code: when === 'suppress' ? 'breakpoint-toggle-rejected' : 'breakpoint-restore' });
    assert.equal(session.phase, 'closed');
    assert.ok(calls.some(([name, id, enabled]) => name === 'controller.setBreakpointEnabled' && id === 2 && enabled));
    assert.ok(calls.some(([name]) => name === 'target.close'));
    assert.ok(calls.some(([name]) => name === 'controller.close'));
    assert.equal(calls.some(([name, flag]) => name === 'controller.advance' && flag === 'break_next_line'), when === 'restore');
  });
});

test('Oracle Probe requires matching owned JDBC identity, current debug source and safe bind shape before launch', async t => {
  for (const [label, configure, code] of [
    ['another instance', ({ controller }) => { controller.identity.instance = '2'; }, 'identity-mismatch'],
    ['same physical Oracle session', ({ controller }) => { controller.identity.session = '101'; }, 'identity-mismatch'],
    ['another PDB', ({ target }) => { target.identity.container = 'CDB$ROOT'; }, 'identity-mismatch'],
    ['stale source', ({ controller }) => { controller.inspectSource = async () => ({ sourceHash: 'b'.repeat(64), debuggable: true }); }, 'stale-source'],
    ['source without debug info', ({ controller }) => { controller.inspectSource = async () => ({ sourceHash: routine.sourceHash, debuggable: false }); }, 'no-debug-info']
  ]) {
    await t.test(label, async () => {
      const created = fixture();
      configure(created);
      await assert.rejects(created.session.start(routine), { code });
      assert.equal(created.session.phase, 'closed');
      assert.ok(created.calls.some(([name]) => name === 'target.close'));
      assert.ok(!created.calls.some(([name]) => ['target.prepareRoutine', 'target.initialize', 'target.arm', 'target.callRoutine'].includes(name)));
    });
  }
  const { session, calls } = fixture();
  await assert.rejects(session.start({ ...routine, owner: 'OTHER' }), { code: 'invalid-routine' });
  await assert.rejects(session.start({ ...routine, name: ['CALCULATE'] }), { code: 'invalid-routine' });
  await assert.rejects(session.start({ ...routine, name: 'CALCULATE();' }), { code: 'invalid-routine' });
  await assert.rejects(session.start(routine, [{ type: 'NUMBER', value: '7+8' }]), { code: 'invalid-bind' });
  await assert.rejects(session.start(routine, Array(1)), { code: 'invalid-bind' });
  assert.deepEqual(calls, []);
});

test('Oracle Probe cannot read a foreign frame and never treats an unassigned breakpoint as verified', async () => {
  const { session, controller, calls } = fixture();
  controller.advance = async () => event('reason_enter', { line: 4, program: { ...routine, owner: 'OTHER' }, breakpointId: 320 });
  controller.setBreakpoint = async () => ok;
  await session.start(routine);
  const paused = await session.step('stepInto');
  assert.equal(paused.breakpointId, null);
  await assert.rejects(session.readScalar('ANSWER'), { code: 'outside-owner' });
  await assert.rejects(session.setBreakpoint(8), { code: 'protocol' });
  assert.ok(!calls.some(([name]) => name === 'controller.getValue' || name === 'controller.deleteBreakpoint'));
  assert.equal(session.phase, 'closed');
});

test('Oracle Probe aborts a stable paused target through Probe before cancelling the JDBC invocation', async () => {
  const { session, calls } = fixture();
  await session.start(routine);
  const stopping = session.stop();
  assert.equal(session.stop(), stopping);
  assert.deepEqual(await stopping, { complete: true, issues: [] });
  assert.deepEqual(calls.slice(-6), [
    ['controller.advance', 'abort_execution'], ['target.rollback'],
    ['target.close'], ['controller.detach'], ['controller.rollback'], ['controller.close']
  ]);
});

test('a completed target wins over a pending SYNCHRONIZE and the owned connections close', async () => {
  const { session, target, controller, calls } = fixture({ options: { commandTimeoutMs: 50 } });
  target.callRoutine = async () => numeric('43');
  controller.synchronize = () => new Promise(() => {});
  assert.deepEqual(await session.start(routine), { kind: 'finished', value: numeric('43'), cleanup: { complete: true, issues: [] } });
  assert.equal(session.phase, 'closed');
  assert.ok(!calls.some(([name]) => name === 'controller.detach'));
  assert.deepEqual(calls.slice(-3), [['target.close'], ['controller.abort'], ['controller.close']]);
});

test('Oracle Probe timeout or communication failure cancels and closes without re-running the routine', async t => {
  for (const [name, result] of [
    ['JDBC deadline', () => new Promise(() => {})],
    ['Oracle timeout', () => ({ status: 'error_timeout' })],
    ['Oracle timeout event', () => event('reason_timeout')],
    ['Oracle communication error', () => ({ status: 'error_communication' })]
  ]) {
    await t.test(name, async () => {
      const { session, controller, calls } = fixture({ options: { commandTimeoutMs: 30 } });
      controller.synchronize = result;
      await assert.rejects(session.start(routine), { code: name.includes('communication') ? 'communication' : 'timeout' });
      assert.equal(session.phase, 'closed');
      assert.equal(calls.filter(([call]) => call === 'target.callRoutine').length, 1);
      assert.ok(calls.some(([call]) => call === 'target.cancelRoutine'));
      assert.ok(!calls.some(([call]) => call === 'controller.advance'));
      assert.ok(calls.findIndex(([call]) => call === 'target.close') < calls.findIndex(([call]) => call === 'controller.close'));
    });
  }
});

test('an in-flight controller command is exclusive and can be stopped without overlapping an abort CONTINUE', async () => {
  const { session, controller, calls, effects } = fixture();
  const entered = latch();
  controller.advance = effects('controller.advance', flag => {
    assert.equal(flag, 'break_any_call');
    entered.resolve();
    return new Promise(() => {});
  });
  await session.start(routine);
  const continuing = session.step('stepInto');
  await entered.promise;
  await assert.rejects(session.setBreakpoint(8), { code: 'invalid-phase' });
  const rejected = assert.rejects(continuing, { code: 'stopped' });
  assert.deepEqual(await session.stop(), { complete: true, issues: [] });
  await rejected;
  assert.equal(session.phase, 'closed');
  assert.deepEqual(calls.filter(([name]) => name === 'controller.advance'), [['controller.advance', 'break_any_call']]);
  assert.ok(calls.some(([name]) => name === 'target.cancelRoutine'));
});

test('a cancelled open reports uncertain cleanup and aborts its late returned lease', async () => {
  const { calls, transport, target, session, effects } = fixture({ options: { cleanupTimeoutMs: 20 } });
  const entered = latch();
  const opened = latch();
  const released = latch();
  target.close = effects('target.close', () => released.resolve());
  transport.openTarget = effects('transport.openTarget', () => {
    entered.resolve();
    return opened.promise;
  });
  const starting = session.start(routine);
  await entered.promise;
  const rejected = assert.rejects(starting, { code: 'stopped' });
  assert.deepEqual(await session.stop(), { complete: false, issues: ['target.open'] });
  opened.resolve(target);
  await Promise.all([released.promise, rejected]);
  assert.deepEqual(calls, [['transport.openTarget', origin], ['target.abort'], ['target.close']]);
});

test('a failed target close is reported and the controller lease still closes', async () => {
  const { session, target, calls } = fixture();
  target.close = async () => { throw new Error('connection close failed'); };
  await session.start(routine);
  assert.deepEqual(await session.stop(), { complete: false, issues: ['target.close'] });
  assert.ok(calls.some(([name]) => name === 'controller.close'));
  assert.ok(!calls.some(([name]) => name === 'controller.detach'));
});

test('Oracle JDBC closes only after confirmed rollback or a lease-local disconnect', async t => {
  for (const abortFails of [false, true]) {
    await t.test(abortFails ? 'both rollback and disconnect fail' : 'rollback fails and disconnect succeeds', async () => {
      const { session, target, calls, effects } = fixture();
      target.rollback = effects('target.rollback', () => { throw new Error('rollback was not acknowledged'); });
      if (abortFails) target.abort = effects('target.abort', () => { throw new Error('disconnect failed'); });
      await session.start(routine);
      const cleanup = await session.stop();
      assert.deepEqual(cleanup.issues, ['target.rollback', ...(abortFails ? ['target.abort'] : [])]);
      const targetCleanup = calls.filter(([name]) => ['target.rollback', 'target.abort', 'target.close'].includes(name));
      assert.deepEqual(targetCleanup, [['target.rollback'], ['target.abort'], ...(abortFails ? [] : [['target.close']])]);
      assert.equal(calls.some(([name]) => name === 'controller.detach'), !abortFails);
    });
  }
});
