'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const test = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const { createOracleProbeJdbcTransport } = require('../src/db/oracle-debug/probe-jdbc');
const { OracleProbeSession } = require('../src/db/oracle-debug/probe-session');
const { stepTargets } = require('../src/db/oracle-debug/probe-step-targets');
const { makeOracleProbeAdapter } = require('../src/db/oracle-debug/probe-debug-adapter');
const { anonymousProcedureCall, captureAnonymousProcedure } = require('../src/db/oracle-debug/probe-anonymous-call');

const descriptor = process.env.ROCKETBRAIN_ORACLE_PROBE_FIXTURE;
const deadline = () => ({ signal: AbortSignal.timeout(20_000), timeoutMs: 20_000 });
const owner = 'RB_PROBE_TEST';
const program = name => ({ owner, name, type: 'FUNCTION' });
const packaged = { owner, name: 'RB_PROBE_PACKAGE', type: 'PACKAGE BODY' };
const live = { skip: !descriptor && 'Start the repository-owned Oracle Free verification workflow.', timeout: 120_000 };

async function withProbe(program, exercise, duringSuppression, options = {}) {
  const fixture = JSON.parse(await fs.readFile(descriptor, 'utf8'));
  assert.equal(fixture.kind, 'RocketbrainOwnedOracleFreeProbeFixture-v1');
  assert.equal(fixture.profile.host, '127.0.0.1');
  assert.equal(fixture.profile.user, owner);
  assert.equal(fixture.origin.owner, owner);
  assert.equal(fixture.origin.container, 'FREEPDB1');
  assert.match(fixture.origin.id, /^probe-[a-f\d]{24}$/);
  const jdbc = createOracleProbeJdbcTransport({ async resolveProfile(id, revision) {
    assert.equal(id, fixture.origin.id);
    assert.equal(revision, fixture.origin.revision);
    return fixture.profile;
  } });
  let source, routine;
  const { contextBlock, beforeAttach, throughAdapter, onBreakpointToggle, expectStartError, ...sessionOptions } = options;
  const call = contextBlock && anonymousProcedureCall(contextBlock);
  if (contextBlock) {
    assert.ok(call);
    const captured = await captureAnonymousProcedure(jdbc, fixture.origin, call);
    routine = captured.routine;
    const { sourceHash, specHash, entry, sequence, ...unit } = routine;
    assert.deepEqual(unit, program);
    if (call.packageName) {
      assert.equal(entry, call.name);
      assert.match(specHash, /^[a-f\d]{64}$/);
      assert.deepEqual(sequence, call.sequence);
    }
    source = { source: captured.text, sourceHash, debuggable: true };
  } else {
    const observer = await jdbc.openController(fixture.origin, deadline());
    try { source = await observer.inspectCallee(program, deadline()); }
    finally {
      try { await observer.rollback(deadline()); }
      catch { await observer.abort(deadline()); }
      await observer.close(deadline());
    }
    routine = { ...program, sourceHash: source?.sourceHash };
  }
  assert.match(source?.sourceHash, /^[a-f\d]{64}$/);
  assert.equal(source.debuggable, true);
  let invoked = false;
  const transport = { async openTarget(...args) {
    const target = await jdbc.openTarget(...args);
    return { ...target, async callRoutine(...call) {
      invoked = true;
      return target.callRoutine(...call);
    } };
  }, async openController(...args) {
    if (beforeAttach) assert.equal(invoked, true, 'The target invocation must precede opening its debugger.');
    const lease = await jdbc.openController(...args);
    if (!duringSuppression && !onBreakpointToggle) return lease;
    return { ...lease, async setBreakpointEnabled(id, enabled, commandDeadline) {
      const result = await lease.setBreakpointEnabled(id, enabled, commandDeadline);
      if (result.status === 'success') {
        onBreakpointToggle?.(id, enabled);
        if (!enabled) await duringSuppression?.();
      }
      return result;
    } };
  } };
  const session = new OracleProbeSession(transport, fixture.origin, { commandTimeoutMs: 15_000, runTimeoutMs: 90_000,
    cleanupTimeoutMs: 5_000, serverTimeoutSeconds: 30, ...sessionOptions });
  try {
    const bindings = call?.args ?? [{ type: 'NUMBER', value: '5' }];
    if (expectStartError) {
      await assert.rejects(session.start(routine, bindings), { code: expectStartError });
      assert.equal(invoked, false, 'Rejected package calls must not execute.');
      assert.equal(session.phase, 'closed');
      return;
    }
    if (throughAdapter) {
      await exercise(session, source.source, { routine, arguments: bindings });
      return;
    }
    let starting;
    if (beforeAttach) {
      const pending = await session.startForAttach(routine, bindings);
      assert.equal(invoked, true);
      assert.equal(session.phase, 'awaiting-attach');
      if (await beforeAttach(session, pending) === false) return;
      starting = await session.attachStartedTarget();
    } else starting = await session.start(routine, bindings);
    assert.equal(starting.kind, 'paused');
    assert.equal(starting.reason, 'reason_interpreter_starting');
    await exercise(session, line => ({ ...program, line }), source.source);
  } finally { await session.stop(); }
}

async function breakAt(session, location, breakpoint) {
  breakpoint ??= await session.setBreakpoint(location.line);
  const stopped = await session.step('resume');
  assert.equal(stopped.reason, 'reason_breakpoint');
  assert.deepEqual(stopped.location, location);
  assert.equal(stopped.breakpointId, breakpoint.id);
  return stopped;
}

async function readNumber(session, name) {
  const result = await session.readScalar(name);
  assert.equal(result.kind, 'value');
  return Number(result.value.trim());
}

async function finish(session, value) {
  const result = await session.step('resume');
  assert.equal(result.kind, 'finished');
  assert.equal(result.value.type, 'NUMBER');
  assert.equal(Number(result.value.value), value);
  assert.deepEqual(result.cleanup, { complete: true, issues: [] });
  assert.equal(session.phase, 'closed');
}

test('Oracle Free debug context binds one anonymous procedure call and pauses in its exact deployed source', live,
  () => withProbe({ owner, name: 'RB_PROBE_CONTEXT_CALL', type: 'PROCEDURE' }, async (session, here, source) => {
    const line = source.split('\n').findIndex(row => row.includes('INSERT INTO RB_PROBE_TEST.RB_PROBE_EVENTS')) + 1;
    assert.ok(line > 1);
    await breakAt(session, here(line));
    assert.equal(await readNumber(session, 'V_TOTAL'), 20);
    assert.equal((await session.readScalar('P_LABEL')).value, "O'Brien; END;");
    const result = await session.step('resume');
    assert.equal(result.kind, 'finished');
    assert.equal(result.value, null);
    assert.deepEqual(result.cleanup, { complete: true, issues: [] });
  }, undefined, { contextBlock: "BEGIN RB_PROBE_TEST.RB_PROBE_CONTEXT_CALL(7, 'O''Brien; END;'); END;\n/\n" }));

test('Oracle Free resolves a packaged procedure, stops in its body and smart steps to the selected standalone call', live,
  () => withProbe(packaged, async (session, here, source) => {
    assert.match(source, /^PACKAGE BODY[ \t]+RB_PROBE_PACKAGE[ \t]+AS(?:\n|$)/iu);
    const line = source.split('\n').findIndex(row => row.includes('RB_PROBE_FIRST(v_total)')) + 1;
    assert.ok(line > 1);
    const caller = await breakAt(session, here(line));
    assert.equal(await readNumber(session, 'V_TOTAL'), 20);
    assert.equal((await session.readScalar('P_LABEL')).value, "O'Brien; END;");
    const calls = stepTargets(source, owner, caller.location.line);
    const targets = await session.resolveStepTargets(calls.map(item => item.name));
    assert.deepEqual(targets.map(item => item.name), ['RB_PROBE_FIRST', 'RB_PROBE_SECOND']);
    const chosen = await session.stepIntoTarget('RB_PROBE_SECOND');
    assert.equal(chosen.stepTarget, true);
    assert.equal(chosen.location?.name, 'RB_PROBE_SECOND');
    assert.equal(chosen.stackDepth, caller.stackDepth + 1);
    assert.deepEqual(await session.evaluateScalarExpression('P_SEED * 2 + V_VALUE'),
      { kind: 'value', type: 'NUMBER', value: '45' });
    await assert.rejects(session.evaluateScalarExpression('V_TOTAL + P_SEED'), { code: 'invalid-expression' });
    assert.equal(await readNumber(session, 'P_SEED'), 30);
    assert.deepEqual(await session.step('resume'), { kind: 'finished', value: null, cleanup: { complete: true, issues: [] } });
  }, undefined, { contextBlock: "BEGIN RB_PROBE_TEST.RB_PROBE_PACKAGE.RUN_JOB(7, 'O''Brien; END;'); END;\n/\n" }));

test('Oracle Free package signature rejects overloading, defaults, output, return, private members and mismatched binds', live, async () => {
  for (const member of ['AMBIGUOUS_ENTRY(1)', 'OPTIONAL_INPUT(1)', 'WRITE_OUTPUT(1)', 'RETURN_NUMBER(1)', 'PRIVATE_ENTRY(1)',
    "RUN_JOB('7', 'text')", 'RUN_JOB(7)']) {
    await withProbe(packaged, undefined, undefined, { contextBlock: 'BEGIN RB_PROBE_TEST.RB_PROBE_PACKAGE.' + member + '; END;',
      expectStartError: 'package-signature' });
  }
  await withProbe(packaged, async (session, here, source) => {
    const line = source.split('\n').findIndex(row => row.includes('VALUES(5)')) + 1;
    await breakAt(session, here(line));
    assert.deepEqual(await session.step('resume'), { kind: 'finished', value: null, cleanup: { complete: true, issues: [] } });
  }, undefined, { contextBlock: 'BEGIN RB_PROBE_TEST.RB_PROBE_PACKAGE.NO_INPUT(); END;' });
});

test('Oracle Free uses package-body PL/Scope call signatures to step to the selected local sibling', live, async () => {
  const program = { owner, name: 'RB_PROBE_SIBLINGS', type: 'PACKAGE BODY' };
  await withProbe(program, async (session, here, source) => {
    const line = source.split('\n').findIndex(row => row.includes('FIRST_STEP(v_total); v_total := SECOND_STEP(v_total)')) + 1;
    const caller = await breakAt(session, here(line));
    const following = await session.setBreakpoint(line + 1);
    const choices = await session.resolveStepTargets([]);
    assert.deepEqual(choices.map(item => item.name), ['RB_PROBE_SIBLINGS.FIRST_STEP', 'RB_PROBE_SIBLINGS.SECOND_STEP']);
    assert.notEqual(choices[0].signature, choices[1].signature);
    const target = choices[1];
    const chosen = await session.stepIntoTarget(target.name);
    assert.equal(chosen.stepTarget, true);
    assert.equal(chosen.packageMember, target.name);
    assert.equal(chosen.stackDepth, caller.stackDepth + 1);
    assert.ok(chosen.location.line >= target.first && chosen.location.line <= target.last);
    assert.deepEqual(chosen.location, here(chosen.location.line));
    assert.equal(await readNumber(session, 'P_SEED'), 15);
    assert.equal((await session.setBreakpoint(line)).id, caller.breakpointId);
    await breakAt(session, here(line + 1), following);
    assert.deepEqual(await session.step('resume'), { kind: 'finished', value: null, cleanup: { complete: true, issues: [] } });
  }, undefined, { contextBlock: 'BEGIN RB_PROBE_TEST.RB_PROBE_SIBLINGS.RUN_STAGE(5); END;' });
  await withProbe(program, async (session, here, source) => {
    const line = source.split('\n').findIndex(row => row.includes('FIRST_STEP(v_total); v_total := FIRST_STEP(v_total)')) + 1;
    await breakAt(session, here(line));
    assert.deepEqual(await session.resolveStepTargets([]), []);
    await assert.rejects(session.stepIntoTarget('RB_PROBE_SIBLINGS.FIRST_STEP'), { code: 'invalid-step-target' });
    assert.equal(session.phase, 'paused');
    assert.equal(await session.removeBreakpoint(line), true);
    assert.deepEqual(await session.step('resume'), { kind: 'finished', value: null, cleanup: { complete: true, issues: [] } });
  }, undefined, { contextBlock: 'BEGIN RB_PROBE_TEST.RB_PROBE_SIBLINGS.RUN_REPEAT(5); END;' });
});

test('Oracle Free debugs bounded same-package calls in order within one Oracle session and transaction', live, async () => {
  const program = { owner, name: 'RB_PROBE_BATCH', type: 'PACKAGE BODY' };
  const first = 'RB_PROBE_TEST.RB_PROBE_BATCH.SEED_RUN(7);';
  const second = "RB_PROBE_TEST.RB_PROBE_BATCH.READ_RUN('O''Brien; END;');";
  await withProbe(program, async (session, here, source) => {
    const rows = source.split('\n');
    const firstLine = rows.findIndex(row => row.includes('VALUES(p_seed)')) + 1;
    const secondLine = rows.findIndex(row => row.includes('VALUES(v_total)')) + 1;
    assert.ok(firstLine > 1 && secondLine > firstLine);
    const after = await session.setBreakpoint(secondLine);
    await breakAt(session, here(firstLine));
    assert.equal(await readNumber(session, 'P_SEED'), 7);
    await breakAt(session, here(secondLine), after);
    assert.equal(await readNumber(session, 'V_UNCOMMITTED'), 1);
    assert.equal(await readNumber(session, 'V_TOTAL'), 20);
    assert.equal((await session.readScalar('P_LABEL')).value, "O'Brien; END;");
    assert.deepEqual(await session.step('resume'), { kind: 'finished', value: null, cleanup: { complete: true, issues: [] } });
  }, undefined, { contextBlock: 'BEGIN ' + first + ' ' + second + ' END;' });
  await withProbe(program, undefined, undefined, { contextBlock: 'BEGIN ' + first + ' RB_PROBE_TEST.RB_PROBE_BATCH.READ_RUN(2); END;',
    expectStartError: 'package-signature' });
});

test('Oracle Free evaluates scalar fields from the exact owned local PL/SQL record declaration', live, async () => {
  await withProbe({ owner, name: 'RB_PROBE_RECORD', type: 'PROCEDURE' }, async (session, here, source) => {
    const line = source.split('\n').findIndex(row => row.includes('INSERT INTO RB_PROBE_TEST.RB_PROBE_EVENTS')) + 1;
    await breakAt(session, here(line));
    const evaluate = expression => session.evaluateScalarExpression(expression);
    assert.deepEqual(await evaluate('v_state.amount'), { kind: 'value', type: 'NUMBER', value: '7' });
    assert.deepEqual(await evaluate('v_state.amount * 2 + length(v_state.label)'), { kind: 'value', type: 'NUMBER', value: '22' });
    assert.deepEqual(await evaluate("v_state.label || '!'"), { kind: 'value', type: 'VARCHAR2', value: 'active  !' });
    assert.deepEqual(await evaluate('v_state.absent IS NULL'), { kind: 'value', type: 'BOOLEAN', value: 'TRUE' });
    for (const invalid of ['v_state.secret', 'other_record.amount', 'v_state.amount.x', 'v_state.amount(1)', 'schema.function_name(1)']) {
      await assert.rejects(evaluate(invalid), { code: 'invalid-expression' });
    }
    await assert.rejects(session.evaluateScalarExpression('v_state.amount', 1), { code: 'invalid-frame' });
    assert.deepEqual(await evaluate('v_state.amount'), { kind: 'value', type: 'NUMBER', value: '7' });
    assert.deepEqual(await session.step('resume'), { kind: 'finished', value: null, cleanup: { complete: true, issues: [] } });
  });
});

test('Oracle Free reads local BOOLEAN and DATE with Oracle null logic, time, day arithmetic and type checks', live, async () => {
  await withProbe({ owner, name: 'RB_PROBE_TYPED', type: 'PROCEDURE' }, async (session, here, source) => {
    const line = source.split('\n').findIndex(row => row.includes('INSERT INTO RB_PROBE_TEST.RB_PROBE_EVENTS')) + 1;
    assert.equal(line, 12);
    await breakAt(session, here(line));
    const evalValue = async (expression, type, value) => {
      assert.deepEqual(await session.evaluateScalarExpression(expression), value === null
        ? { kind: 'null', type } : { kind: 'value', type, value }, expression);
    };
    await evalValue('v_ready', 'BOOLEAN', 'TRUE');
    await evalValue('v_pending', 'BOOLEAN', 'FALSE');
    await evalValue('v_unknown', 'BOOLEAN', null);
    await evalValue('v_ready AND v_unknown', 'BOOLEAN', null);
    await evalValue('v_unknown OR v_status.marked', 'BOOLEAN', 'TRUE');
    await evalValue('v_pending AND 1 / 0 = 0', 'BOOLEAN', 'FALSE');
    await evalValue('v_unknown IS NULL', 'BOOLEAN', 'TRUE');
    await evalValue('NOT v_status.marked <> v_ready', 'BOOLEAN', 'TRUE');
    await evalValue('CASE WHEN v_unknown THEN v_pending ELSE v_ready END', 'BOOLEAN', 'TRUE');
    await evalValue('coalesce(v_unknown, v_pending, v_ready)', 'BOOLEAN', 'FALSE');
    await evalValue('v_start', 'DATE', '2026-11-30T14:15:16');
    await evalValue('v_missing', 'DATE', null);
    await evalValue("v_start > DATE '2026-11-30'", 'BOOLEAN', 'TRUE');
    await evalValue('v_status.due - v_start', 'NUMBER', '0.5');
    await evalValue('0.5 + v_start', 'DATE', '2026-12-01T02:15:16');
    await evalValue('v_status.due - 0.5', 'DATE', '2026-11-30T14:15:16');
    await evalValue('nvl(v_missing, v_start)', 'DATE', '2026-11-30T14:15:16');
    await evalValue('v_start - NULL', 'DATE', null);
    for (const invalid of ['v_start + v_status.due', 'v_start / 2', '1 - v_start', 'v_ready * 2', 'v_ready > v_pending',
      "v_start = '2026-11-30'", "DATE '2026-02-30'", "DATE '0001-01-01' - 1", 'v_start + 1e125', '1e125 * 1e10']) {
      await assert.rejects(session.evaluateScalarExpression(invalid), { code: 'invalid-expression' }, invalid);
    }
    await evalValue('v_start', 'DATE', '2026-11-30T14:15:16');
    assert.deepEqual(await session.step('resume'), { kind: 'finished', value: null, cleanup: { complete: true, issues: [] } });
  });
});

test('Oracle Database Free Probe breaks, reads a local scalar, steps and returns an owned function result', live,
  () => withProbe(program('RB_PROBE_CALCULATE'), async (session, here) => {
    await breakAt(session, here(7));
    assert.equal(await readNumber(session, 'V_TOTAL'), 7);
    assert.equal(await session.removeBreakpoint(7), true);

    const stepped = await session.step('stepOver');
    assert.equal(stepped.kind, 'paused');
    assert.deepEqual(stepped.location, here(8));
    assert.equal(await readNumber(session, 'V_TOTAL'), 21);
    await finish(session, 21);
  }));

test('Oracle Probe step into stops at the next line and enters a nested owned function', live,
  () => withProbe(program('RB_PROBE_NESTED'), async (session, here) => {
    await breakAt(session, here(6));
    assert.equal(await session.removeBreakpoint(6), true);
    const ordinary = await session.step('stepInto');
    assert.equal(ordinary.kind, 'paused');
    assert.deepEqual(ordinary.location, here(7));

    const nested = await session.step('stepInto');
    assert.equal(nested.kind, 'paused');
    assert.deepEqual(nested.location && { owner: nested.location.owner, name: nested.location.name, type: nested.location.type },
      program('RB_PROBE_HELPER'));
    assert.ok(nested.stackDepth > ordinary.stackDepth);
    await finish(session, 21);
  }));

test('Oracle force step over skips recursive breakpoints while the parallel ordinary session still hits them', live,
  () => withProbe(program('RB_PROBE_RECURSE'), async (ordinary, here) => {
    const ordinaryBreakpoint = await ordinary.setBreakpoint(7);
    const ordinaryStart = await breakAt(ordinary, here(7), ordinaryBreakpoint);
    let nested;
    await withProbe(program('RB_PROBE_RECURSE'), async (forced) => {
      const forcedStart = await breakAt(forced, here(7));
      const retained = await forced.setBreakpoint(10);
      const next = await forced.forceStepOver();
      assert.deepEqual(nested.location, here(7));
      assert.equal(nested.breakpointId, ordinaryBreakpoint.id);
      assert.ok(nested.stackDepth > ordinaryStart.stackDepth);

      assert.deepEqual(next.location, here(8));
      assert.equal(next.stackDepth, forcedStart.stackDepth);
      assert.equal(next.breakpointId, null);
      assert.equal(await readNumber(forced, 'V_TOTAL'), 4);
      await breakAt(forced, here(10), retained);
      await finish(forced, 5);
    }, async () => {
      // Wait for the other session while the first Oracle breakpoint is disabled.
      nested ??= await ordinary.step('stepOver');
    });
  }));

test('Oracle forced cursor skips ordinary lines, removes its private point, and restores the user breakpoints', live,
  () => withProbe(program('RB_PROBE_CALCULATE'), async (session, here) => {
    await breakAt(session, here(6));
    await session.setBreakpoint(7);
    const existing = await session.setBreakpoint(9);
    const retained = await session.setBreakpoint(10);
    await assert.rejects(session.forceRunToCursor(3), { code: 'invalid-line' });
    assert.equal(session.phase, 'paused');

    const temporary = await session.forceRunToCursor(8);
    assert.deepEqual(temporary.location, here(8));
    assert.equal(temporary.reason, 'reason_line');
    assert.equal(temporary.breakpointId, null);

    const existingTarget = await session.forceRunToCursor(9);
    assert.deepEqual(existingTarget.location, here(9));
    assert.equal(existingTarget.breakpointId, existing.id);
    assert.equal(await session.setBreakpoint(9), existing);
    // Oracle can stop again while processing the inline IF on this same line.
    assert.equal(await session.removeBreakpoint(9), true);

    await breakAt(session, here(10), retained);
    await finish(session, 21);
  }));

test('Oracle user one-shot breakpoint is deleted on its first exact hit and preserves ordinary breakpoints', live,
  () => withProbe(program('RB_PROBE_RECURSE'), async (parallel, here) => {
    const parallelPoint = await parallel.setBreakpoint(7);
    await withProbe(program('RB_PROBE_RECURSE'), async session => {
      const oneShot = await session.setTemporaryBreakpoint(7);
      const ordinary = await session.setBreakpoint(10);
      await assert.rejects(session.setTemporaryBreakpoint(10), { code: 'breakpoint-conflict' });
      const removedBeforeHit = await session.setTemporaryBreakpoint(8);
      assert.equal(await session.removeTemporaryBreakpoint(removedBeforeHit.line), true);

      const first = await session.step('resume');
      assert.equal(first.reason, 'reason_breakpoint');
      assert.deepEqual(first.location, here(7));
      assert.deepEqual(first.temporaryBreakpoint, oneShot);
      assert.equal(first.breakpointId, null);
      assert.equal(await session.removeTemporaryBreakpoint(7), false);
      await breakAt(parallel, here(7), parallelPoint);

      const retained = await breakAt(session, here(10), ordinary);
      assert.ok(retained.stackDepth > first.stackDepth);
      assert.equal(retained.temporaryBreakpoint, undefined);
      assert.equal(await session.removeBreakpoint(10), true);
      await finish(session, 5);
    });
  }));

test('Oracle ordinary run to cursor respects earlier breakpoints and clears an interrupted private target', live,
  () => withProbe(program('RB_PROBE_CALCULATE'), async (session, here) => {
    const reached = await session.runToCursor(6);
    assert.deepEqual(reached.location, here(6));
    assert.equal(reached.reason, 'reason_line');
    assert.equal(reached.breakpointId, null);
    const intermediate = await session.setBreakpoint(7);
    const later = await session.setBreakpoint(10);
    await assert.rejects(session.runToCursor(3), { code: 'invalid-line' });
    const interrupted = await session.runToCursor(8);
    assert.deepEqual(interrupted.location, here(7));
    assert.equal(interrupted.breakpointId, intermediate.id);
    assert.equal(await session.removeBreakpoint(7), true);

    // A normal resume proceeds past line 8 after the interrupted cursor run.
    await breakAt(session, here(10), later);
    await finish(session, 21);
  }));

test('Oracle Smart Step Into reaches the selected second call with the caller breakpoint still installed', live, async () => {
  const toggles = [];
  await withProbe(program('RB_PROBE_SMART'), async (session, here, source) => {
    const callerBreakpoint = await session.setBreakpoint(6);
    const other = await session.setBreakpoint(7);
    const caller = await breakAt(session, here(6), callerBreakpoint);
    const calls = stepTargets(source, owner, caller.location.line);
    const targets = await session.resolveStepTargets([...calls.map(item => item.name), 'DOES_NOT_EXIST']);
    assert.deepEqual(targets.map(target => target.name), ['RB_PROBE_FIRST', 'RB_PROBE_SECOND']);
    const selected = await session.stepIntoTarget('RB_PROBE_SECOND');
    assert.equal(selected.kind, 'paused');
    assert.equal(selected.location?.name, 'RB_PROBE_SECOND');
    assert.equal(selected.stackDepth, caller.stackDepth + 1);
    assert.equal(selected.stepTarget, true);
    assert.deepEqual(selected.callee.target, targets[1]);
    assert.match(selected.callee.source, /FUNCTION\s+RB_PROBE_SECOND\(/);
    assert.equal(selected.breakpointId, null);
    assert.deepEqual(toggles, [[callerBreakpoint.id, false], [callerBreakpoint.id, true]]);
    assert.equal((await session.setBreakpoint(6)).id, callerBreakpoint.id);
    await breakAt(session, here(7), other);
    assert.equal(await session.removeBreakpoint(6), true);
    await finish(session, 30);
  }, undefined, { onBreakpointToggle: (id, enabled) => toggles.push([id, enabled]) });
});

test('Oracle Force Step Into bypasses the same owned routine filter respected by ordinary Step Into', live, async () => {
  const options = { skipStepInto: ['RB_PROBE_FIRST'] };
  const routine = program('RB_PROBE_FILTER');
  await withProbe(routine, async (session, here) => {
    await breakAt(session, here(6));
    await session.removeBreakpoint(6);
    const filtered = await session.step('stepInto');
    assert.deepEqual(filtered.location, here(7));
    await finish(session, 15);
  }, undefined, options);
  await withProbe(routine, async (session, here) => {
    const caller = await breakAt(session, here(6));
    await session.removeBreakpoint(6);
    const forced = await session.forceStepInto();
    assert.equal(forced.location?.name, 'RB_PROBE_FIRST');
    assert.equal(forced.stackDepth, caller.stackDepth + 1);
    assert.match(forced.callee.source, /FUNCTION\s+RB_PROBE_FIRST\(/);
    await finish(session, 15);
  }, undefined, options);
});

test('Oracle attaches to a previously invoked and still-live owned Probe target, then breaks and rolls back', live,
  () => withProbe(program('RB_PROBE_CALCULATE'), async (session, here) => {
    await breakAt(session, here(7));
    assert.equal(await readNumber(session, 'V_TOTAL'), 7);
    await finish(session, 21);
  }, undefined, { async beforeAttach(session) {
    await delay(175);
    assert.equal(session.phase, 'awaiting-attach');
    assert.equal(session.outcome, undefined);
  } }));

test('An Oracle target that expires before attachment releases the only opened lease', live,
  () => withProbe(program('RB_PROBE_CALCULATE'), () => assert.fail('The abandoned target must never attach.'), undefined,
    { attachTimeoutMs: 250, async beforeAttach(session, pending) {
      await pending.targetFinished;
      const cleanup = await session.stop();
      assert.deepEqual(cleanup, { complete: true, issues: [] });
      assert.equal(session.phase, 'closed');
      await assert.rejects(session.attachStartedTarget(), { code: 'invalid-phase' });
      return false;
    } }));

test('Oracle evaluates bounded typed scalar expressions in the owned breakpoint frame without changing it', live,
  () => withProbe(program('RB_PROBE_EXPRESSIONS'), async (session, here) => {
    await breakAt(session, here(8));
    const number = value => ({ kind: 'value', type: 'NUMBER', value });
    const string = value => ({ kind: 'value', type: 'VARCHAR2', value });
    const bool = value => ({ kind: 'value', type: 'BOOLEAN', value });
    assert.equal(await readNumber(session, 'V_AMOUNT'), 1.25);
    assert.deepEqual(await session.evaluateScalarExpression('(v_amount + 0.25) * p_seed'), number('7.5'));
    assert.deepEqual(await session.evaluateScalarExpression('9007199254740993 + 1'), number('9007199254740994'));
    assert.deepEqual(await session.evaluateScalarExpression("v_text || ':' || v_empty || 'end'"), string('007 :end'));
    assert.deepEqual(await session.evaluateScalarExpression("'x' = 'x ' AND v_amount >= 1"), bool('TRUE'));
    assert.deepEqual(await session.evaluateScalarExpression("v_empty = 'x'"), { kind: 'null', type: 'BOOLEAN' });
    assert.deepEqual(await session.evaluateScalarExpression('v_empty IS NULL'), bool('TRUE'));
    assert.deepEqual(await session.evaluateScalarExpression('FALSE AND 1 / 0 = 0'), bool('FALSE'));
    assert.deepEqual(await session.evaluateScalarExpression('TRUE OR 1 / 0 = 0'), bool('TRUE'));
    assert.deepEqual(await session.evaluateScalarExpression(
      'CASE WHEN v_amount < 0 THEN 1 / 0 WHEN v_amount = 1.25 THEN p_seed + v_amount ELSE 1 / 0 END'), number('6.25'));
    assert.deepEqual(await session.evaluateScalarExpression('round(abs(-v_amount) + 0.255, 2)'), number('1.51'));
    assert.deepEqual(await session.evaluateScalarExpression('trunc(v_amount, 1) + mod(p_seed, 2)'), number('2.2'));
    assert.deepEqual(await session.evaluateScalarExpression('ceil(v_amount) + floor(v_amount) + sign(-v_amount)'), number('2'));
    assert.deepEqual(await session.evaluateScalarExpression("upper(substr(trim(v_text) || 'de', 3, 3))"), string('7DE'));
    assert.deepEqual(await session.evaluateScalarExpression("length(replace(lower(' A-a '), '-', ''))"), number('4'));
    assert.deepEqual(await session.evaluateScalarExpression("nvl(v_empty, 'retained')"), string('retained'));
    assert.deepEqual(await session.evaluateScalarExpression('coalesce(NULL, v_amount, 1 / 0)'), number('1.25'));
    assert.deepEqual(await session.evaluateScalarExpression('round(NULL)'), { kind: 'null', type: 'NUMBER' });
    await assert.rejects(session.evaluateScalarExpression('v_amount / 0'), { code: 'invalid-expression' });
    await assert.rejects(session.evaluateScalarExpression('v_text + 1'), { code: 'invalid-expression' });
    await assert.rejects(session.evaluateScalarExpression('ABS(v_text)'), { code: 'invalid-expression' });
    await assert.rejects(session.evaluateScalarExpression('SUBSTR(v_text, 1, 2, 3)'), { code: 'invalid-expression' });
    await assert.rejects(session.evaluateScalarExpression('NVL(v_text, p_seed)'), { code: 'invalid-expression' });
    await assert.rejects(session.evaluateScalarExpression('UTL_RAW.CAST_TO_RAW(v_text)'), { code: 'invalid-expression' });
    await assert.rejects(session.evaluateScalarExpression('v_amount + OTHER_ROUTINE(1)'), { code: 'invalid-expression' });
    await assert.rejects(session.evaluateScalarExpression('v_amount + 1', 1), { code: 'invalid-frame' });
    assert.equal(session.phase, 'paused');
    assert.equal(await readNumber(session, 'V_AMOUNT'), 1.25);
    await finish(session, 2.25);
  }));

function observeAdapter(session, source, launch) {
  const adapter = makeOracleProbeAdapter({ EventEmitter: class {
      event = listener => { this.listener = listener; };
      fire(packet) { this.listener(packet); }
      dispose() {}
  } }, session, { ...launch, source });
  const packets = [];
  adapter.onDidSendMessage(packet => packets.push(packet));
  let seq = 0;
  const send = (command, args) => {
    adapter.handleMessage({ type: 'request', seq: ++seq, command, arguments: args });
    return seq;
  };
  async function waitFor(predicate) {
    for (let attempt = 0; attempt < 400; attempt++) {
      const packet = packets.find(predicate);
      if (packet) return packet;
      await delay(25);
    }
    throw Error('Missing Oracle debugger packet: ' + JSON.stringify(packets.slice(-8)));
  }
  const reply = id => waitFor(packet => packet.request_seq === id);
  const answer = async id => {
    const packet = await reply(id);
    assert.equal(packet.success, true, packet.message);
    return packet.body;
  };
  const event = (name, after = 0) => waitFor(packet => packet.event === name && packet.seq > after);
  const request = (name, args) => answer(send(name, args));
  return { adapter, packets, send, reply, answer, event, request };
}

test('Oracle adapter expands owned records with typed DAP children and invalidates references on the next pause', live, async () => {
  for (const fixture of [
    { name: 'RB_PROBE_RECORD', line: 7, expression: 'v_state', fields: [
      ['AMOUNT', 'NUMBER', '7'], ['LABEL', 'VARCHAR2', 'active  '], ['ABSENT', 'NUMBER', 'NULL']
    ] },
    { name: 'RB_PROBE_TYPED', line: 12, expression: 'v_status', fields: [
      ['MARKED', 'BOOLEAN', 'TRUE'], ['DUE', 'DATE', '2026-12-01T02:15:16']
    ] }
  ]) await withProbe({ owner, name: fixture.name, type: 'PROCEDURE' }, async (session, source, launch) => {
    const { adapter, send, reply, answer, event, request } = observeAdapter(session, source, { ...launch, variables: [fixture.expression] });
    try {
      await request('initialize');
      const pending = send('launch');
      await event('initialized');
      const { breakpoints: [breakpoint] } = await request('setBreakpoints', {
        source: { sourceReference: 1 }, breakpoints: [{ line: fixture.line }]
      });
      assert.equal(breakpoint.verified, true);
      await request('configurationDone');
      await answer(pending);
      const entry = await event('stopped');
      await request('continue', { threadId: 1 });
      const stopped = await event('stopped', entry.seq);
      assert.deepEqual(stopped.body.hitBreakpointIds, [breakpoint.id]);
      const { stackFrames: [frame] } = await request('stackTrace', { threadId: 1 });
      const evaluate = (context, frameId) => request('evaluate', { expression: fixture.expression, frameId, context });
      const evaluated = await evaluate('watch', frame.id);
      const variablesReference = evaluated.variablesReference;
      assert.ok(Number.isInteger(variablesReference) && variablesReference > 0);
      assert.deepEqual(evaluated, { result: 'RECORD', type: 'RECORD', variablesReference, namedVariables: fixture.fields.length });
      assert.deepEqual(await evaluate('hover', frame.id), evaluated);
      const { scopes: [scope] } = await request('scopes', { frameId: frame.id });
      const { variables: [item] } = await request('variables', { variablesReference: scope.variablesReference });
      assert.equal(item.variablesReference, variablesReference);
      const { variables } = await request('variables', { variablesReference });
      assert.deepEqual(variables.map(field => [field.name, field.type, field.value]), fixture.fields);
      assert.ok(variables.every(field => field.variablesReference === 0 && field.evaluateName.startsWith(fixture.expression.toUpperCase() + '.')));
      assert.deepEqual((await request('variables', { variablesReference, filter: 'named', start: 1, count: 1 })).variables, [variables[1]]);
      assert.deepEqual(await request('variables', { variablesReference, filter: 'indexed' }), { variables: [] });
      await request('next', { threadId: 1 });
      const later = await event('stopped', stopped.seq);
      assert.equal((await reply(send('variables', { variablesReference }))).success, false);
      const { stackFrames: [newFrame] } = await request('stackTrace', { threadId: 1 });
      const newObject = await evaluate('watch', newFrame.id);
      assert.notEqual(newObject.variablesReference, variablesReference);
      await request('continue', { threadId: 1 });
      await event('terminated', later.seq);
      assert.deepEqual(session.outcome, { kind: 'finished', value: null });
      assert.equal(session.phase, 'closed');
    } finally { adapter.dispose(); }
  }, undefined, { throughAdapter: true });
});

test('Oracle adapter applies conditions, periodic hits and logpoints to real owned PL/SQL frames', live,
  () => withProbe(program('RB_PROBE_BREAKPOINTS'), async (session, source, launch) => {
    const { adapter, packets, send, answer, event, request } = observeAdapter(session, source, launch);
    const logs = () => packets.filter(packet => packet.event === 'output').map(packet => packet.body.output);
    async function continueTo(after, breakpoint, line, expression, result) {
      await request('continue', { threadId: 1 });
      const stopped = await event('stopped', after.seq);
      assert.deepEqual(stopped.body.hitBreakpointIds, [breakpoint.id]);
      const { stackFrames: [frame] } = await request('stackTrace', { threadId: 1 });
      assert.equal(frame.line, line);
      assert.deepEqual(await request('evaluate', { frameId: frame.id, expression }), { result, variablesReference: 0 });
      return stopped;
    }
    try {
      const caps = await request('initialize');
      assert.equal(caps.supportsConditionalBreakpoints, true);
      assert.equal(caps.supportsHitConditionalBreakpoints, true);
      assert.equal(caps.supportsLogPoints, true);
      const pending = send('launch');
      await event('initialized');
      const { breakpoints } = await request('setBreakpoints', { source: { sourceReference: 1 }, breakpoints: [
        { line: 9, condition: 'v_index >= 2', hitCondition: '2' },
        { line: 10, condition: 'v_index <= 4', hitCondition: '2', logMessage: 'index={v_index}, total={v_result}' },
        { line: 12 }
      ] });
      assert.deepEqual(breakpoints.map(item => item.verified), [true, true, true]);
      await request('configurationDone');
      await answer(pending);
      const start = await event('stopped');
      const firstMatch = await continueTo(start, breakpoints[0], 9, 'v_index', '3');
      assert.deepEqual(logs(), ['index=2, total=4\n']);

      const secondMatch = await continueTo(firstMatch, breakpoints[0], 9, 'v_index', '5');
      assert.deepEqual(logs(), ['index=2, total=4\n', 'index=4, total=13\n']);
      const ordinary = await continueTo(secondMatch, breakpoints[2], 12, 'v_result', '20');
      await request('continue', { threadId: 1 });
      await event('terminated', ordinary.seq);
      assert.equal(session.phase, 'closed');
    } finally { adapter.dispose(); }
  }, undefined, { throughAdapter: true }));
