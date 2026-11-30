'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const test = require('node:test');
const { createOracleProbeJdbcTransport } = require('../src/db/oracle-debug/probe-jdbc');
const { OracleProbeSession } = require('../src/db/oracle-debug/probe-session');

const descriptor = process.env.ROCKETBRAIN_ORACLE_PROBE_FIXTURE;
const deadline = () => ({ signal: AbortSignal.timeout(20_000), timeoutMs: 20_000 });
const owner = 'RB_PROBE_TEST';
const program = name => ({ owner, name, type: 'FUNCTION' });
const live = { skip: !descriptor && 'Start the repository-owned Oracle Free verification workflow.', timeout: 120_000 };

async function withProbe(program, exercise) {
  const fixture = JSON.parse(await fs.readFile(descriptor, 'utf8'));
  assert.equal(fixture.kind, 'RocketbrainOwnedOracleFreeProbeFixture-v1');
  assert.equal(fixture.profile.host, '127.0.0.1');
  assert.equal(fixture.profile.user, owner);
  assert.equal(fixture.origin.owner, owner);
  assert.equal(fixture.origin.container, 'FREEPDB1');
  assert.match(fixture.origin.id, /^probe-[a-f\d]{24}$/);
  const transport = createOracleProbeJdbcTransport({ async resolveProfile(id, revision) {
    assert.equal(id, fixture.origin.id);
    assert.equal(revision, fixture.origin.revision);
    return fixture.profile;
  } });
  const observer = await transport.openController(fixture.origin, deadline());
  let source;
  try { source = await observer.inspectSource(program, deadline()); }
  finally {
    try { await observer.rollback(deadline()); }
    catch { await observer.abort(deadline()); }
    await observer.close(deadline());
  }
  assert.match(source?.sourceHash, /^[a-f\d]{64}$/);
  assert.equal(source.debuggable, true);
  const session = new OracleProbeSession(transport, fixture.origin, { commandTimeoutMs: 15_000, runTimeoutMs: 90_000,
    cleanupTimeoutMs: 5_000, serverTimeoutSeconds: 30 });
  try {
    const starting = await session.start({ ...program, sourceHash: source.sourceHash }, [{ type: 'NUMBER', value: '5' }]);
    assert.equal(starting.kind, 'paused');
    assert.equal(starting.reason, 'reason_interpreter_starting');
    await exercise(session, line => ({ ...program, line }));
  } finally { await session.stop(); }
}

async function breakAt(session, location) {
  const breakpoint = await session.setBreakpoint(location.line);
  const stopped = await session.step('resume');
  assert.equal(stopped.reason, 'reason_breakpoint');
  assert.equal(stopped.breakpointId, breakpoint.id);
  assert.deepEqual(stopped.location, location);
  return stopped;
}

async function finish(session) {
  const result = await session.step('resume');
  assert.equal(result.kind, 'finished');
  assert.equal(result.value.type, 'NUMBER');
  assert.equal(Number(result.value.value), 21);
  assert.deepEqual(result.cleanup, { complete: true, issues: [] });
  assert.equal(session.phase, 'closed');
}

test('Oracle Database Free Probe breaks, reads a local scalar, steps and returns an owned function result', live,
  () => withProbe(program('RB_PROBE_CALCULATE'), async (session, here) => {
    await breakAt(session, here(7));
    const before = await session.readScalar('V_TOTAL');
    assert.equal(before.kind, 'value');
    assert.equal(Number(before.value.trim()), 7);
    assert.equal(await session.removeBreakpoint(7), true);

    const stepped = await session.step('stepOver');
    assert.equal(stepped.kind, 'paused');
    assert.deepEqual(stepped.location, here(8));
    const after = await session.readScalar('V_TOTAL');
    assert.equal(after.kind, 'value');
    assert.equal(Number(after.value.trim()), 21);
    await finish(session);
  }));

test('Oracle Probe step into stops at the next plain source line, then enters a nested owned function', live,
  () => withProbe(program('RB_PROBE_NESTED'), async (session, here) => {
    await breakAt(session, here(6));
    assert.equal(await session.removeBreakpoint(6), true);
    const ordinary = await session.step('stepInto');
    assert.equal(ordinary.kind, 'paused');
    assert.deepEqual(ordinary.location, here(7));

    const nested = await session.step('stepInto');
    assert.equal(nested.kind, 'paused');
    assert.deepEqual(nested.location && { owner: nested.location.owner, name: nested.location.name, type: nested.location.type }, program('RB_PROBE_HELPER'));
    assert.ok(nested.stackDepth > ordinary.stackDepth);
    await finish(session);
  }));
