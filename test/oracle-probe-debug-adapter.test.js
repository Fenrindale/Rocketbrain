'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { makeOracleProbeAdapter } = require('../src/db/oracle-debug/probe-debug-adapter');
const { stepTargets, packageStepTargets } = require('../src/db/oracle-debug/probe-step-targets');
const { declaredScalars, parseExpression, scalarOperand } = require('../src/db/oracle-debug/probe-expression');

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
    async evaluateScalarExpression(expression) {
      const plan = parseExpression(expression);
      calls.push(['expression', plan]);
      return { kind: 'value', type: 'NUMBER', value: '743' };
    },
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
  const configured = run.send('setBreakpoints', { source: { sourceReference: 1 }, breakpoints: [{ line: 3 }, { line: 4, condition: 'OTHER_ROUTINE(1)' }] });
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
  const expression = run.send('evaluate', { frameId: id, expression: 'VALUE+8' });
  const injection = run.send('evaluate', { frameId: id, expression: 'VALUE + OTHER_ROUTINE(8)' });
  await run.settled();
  assert.equal(run.answer(vars).body.variables[0].value, '735');
  assert.equal(run.answer(expression).body.result, '743');
  assert.equal(run.answer(injection).success, false);
  assert.deepEqual(run.calls.slice(1), [['set', 3], ['value', 'VALUE'],
    ['expression', [['VARIABLE', 'VALUE'], ['NUMBER', '8'], ['ADD', null]]]]);
  run.adapter.dispose();
});

test('Oracle breakpoint properties evaluate only confirmed hits and filter without exposing intermediate frames', async () => {
  const hit = (line, location) => ({ ...stopped({ line, ...location }), reason: 'reason_breakpoint', breakpointId: line + 20 });
  const stops = [hit(3), hit(3), hit(4), hit(3), hit(4, { owner: 'OTHER' }), hit(5)];
  const evaluated = [];
  const run = setup({
    phase: 'paused',
    async setBreakpoint(line) { return { id: line + 20, line }; },
    async step(action) {
      assert.equal(action, 'resume');
      assert.ok(stops.length);
      return stops.shift();
    },
    async evaluateScalarExpression(expression, frame) {
      assert.equal(frame, 0);
      evaluated.push(expression);
      if (expression === 'VALUE > 2') return { kind: 'value', type: 'BOOLEAN', value: evaluated.length === 1 ? 'FALSE' : 'TRUE' };
      return { kind: 'value', type: 'NUMBER', value: '4' };
    }
  });
  try {
    await run.start();
    const configured = run.send('setBreakpoints', { source: { sourceReference: 1 }, breakpoints: [
      { line: 3, condition: 'VALUE > 2', hitCondition: '2' },
      { line: 4, logMessage: '{{line}} {VALUE}' },
      { line: 5, condition: 'VALUE' }
    ] });
    run.send('configurationDone');
    await run.settled();
    assert.equal(run.answer(1).body.supportsLogPoints, true);
    assert.deepEqual(run.answer(configured).body.breakpoints.map(item => item.verified), [true, true, true]);

    run.send('continue', { threadId: 1 });
    await run.settled();
    assert.equal(run.observed.filter(packet => packet.event === 'stopped').length, 2);
    assert.deepEqual(run.latestEvent('stopped').hitBreakpointIds, [23]);
    assert.deepEqual(run.latestEvent('output'), { category: 'console', output: '{line} 4\n' });
    assert.deepEqual(evaluated, ['VALUE > 2', 'VALUE > 2', 'VALUE', 'VALUE > 2']);

    run.send('continue', { threadId: 1 });
    await run.settled();
    assert.equal(evaluated.length, 4);
    run.send('continue', { threadId: 1 });
    await run.settled();
    assert.deepEqual(run.latestEvent('stopped').hitBreakpointIds, [25]);
    assert.match(run.latestEvent('output').output, /Use a Boolean Oracle breakpoint condition/u);
  } finally { run.adapter.dispose(); }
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

test('forced DAP requests preserve the pause on invalid cursor source or line and resume only through the selected force action', async () => {
  const touched = [];
  const exact = { path: '/workspace/approved.sql' };
  const run = setup({
    async checkBreakpointLine(line) { touched.push(['check', line]); if (line === 7) throw Error('Not executable.'); },
    async forceStepOver() { touched.push(['over']); return stopped({ line: 5 }); },
    async forceRunToCursor(line) { touched.push(['cursor', line]); return stopped({ line }); },
    async runToCursor(line) { touched.push(['ordinary cursor', line]); return stopped({ line }); }
  }, { sourcePath: exact.path });
  try {
    await run.start();
    run.send('configurationDone');
    const badSource = run.send('rocketbrain/forceRunToCursor', { source: { path: '/foreign.sql' }, line: 7 });
    const sameLine = run.send('rocketbrain/forceRunToCursor', { source: exact, line: 3 });
    const blank = run.send('rocketbrain/forceRunToCursor', { source: exact, line: 7 });
    await run.settled();
    assert.equal(run.answer(badSource).success, false);
    assert.equal(run.answer(sameLine).success, true);
    assert.equal(run.answer(blank).success, false);
    assert.equal(run.latestEvent('continued'), undefined);
    const stack = run.send('stackTrace', { threadId: 1 });
    await run.settled();
    assert.deepEqual(run.answer(stack).body.stackFrames[0].source, { name: 'OBSERVE.sql', path: exact.path });
    const over = run.send('rocketbrain/forceStepOver');
    await run.settled();
    assert.equal(run.answer(over).success, true);
    const cursor = run.send('rocketbrain/forceRunToCursor', { source: exact, line: 8 });
    await run.settled();
    assert.equal(run.answer(cursor).success, true);
    const ordinaryCursor = run.send('rocketbrain/runToCursor', { source: exact, line: 9 });
    await run.settled();
    assert.equal(run.answer(ordinaryCursor).success, true);
    assert.deepEqual(touched, [['check', 7], ['over'], ['check', 8], ['cursor', 8], ['check', 9], ['ordinary cursor', 9]]);
    assert.equal(run.observed.filter(packet => packet.event === 'continued').length, 3);
  } finally { run.adapter.dispose(); }
});

test('DAP arms source-pinned one-shot reservations after ordinary requests and retires them before emitting their stop', async () => {
  const affected = [];
  const exact = { path: '/owned/observe.sql' };
  const run = setup({
    async setBreakpoint(line) { affected.push(['ordinary', line]); return { id: 93, line }; },
    async setTemporaryBreakpoint(line) { affected.push(['arm', line]); return { id: 74, line }; },
    async removeTemporaryBreakpoint(line) { affected.push(['disarm', line]); return true; },
    async step() { return { ...stopped(), reason: 'reason_breakpoint', temporaryBreakpoint: { id: 74, line: 3 } }; }
  }, { sourcePath: exact.path, temporaryLines: () => [3], onTemporaryRetired: line => affected.push(['retire', line]) });
  try {
    await run.start();
    run.send('setBreakpoints', { source: exact, breakpoints: [{ line: 4 }] });
    run.send('configurationDone');
    await run.settled();
    assert.deepEqual(affected, [['ordinary', 4], ['arm', 3]]);
    const foreign = run.send('rocketbrain/setTemporaryBreakpoint', { source: { path: '/foreign.sql' }, line: 3, enabled: false });
    run.send('continue', { threadId: 1 });
    await run.settled();
    assert.equal(run.answer(foreign).success, false);
    assert.deepEqual(affected, [['ordinary', 4], ['arm', 3], ['retire', 3]]);
    assert.equal(run.latestEvent('stopped').reason, 'breakpoint');
    assert.equal(run.latestEvent('stopped').hitBreakpointIds, undefined);
  } finally { run.adapter.dispose(); }
});

test('Oracle smart candidates exclude duplicate occurrences, indirect names, and quoted or commented SQL', () => {
  const multiline = "/* FIXTURE.DECOY(1)\nFIXTURE.EXTRA(1) */\n" +
    "x := FIXTURE.FIRST(1) + FIXTURE.SECOND(1) + OTHER.FOREIGN(1) + UNSUPPORTED(1);\n" +
    "x := FIRST(1) + FIXTURE.FIRST(2) + 'FIXTURE.QUOTE(1)' + nq'[FIXTURE.ALT('x')]' + FIXTURE.SECOND(1);\n" +
    'x := OTHER.FIXTURE.FOREIGN(1) + "FIXTURE".QUOTED(1) -- FIXTURE.DECOY(1)';
  assert.deepEqual(stepTargets(multiline, 'FIXTURE', 2), []);
  assert.deepEqual(stepTargets(multiline, 'FIXTURE', 3), [{ name: 'FIRST', column: 14 }, { name: 'SECOND', column: 33 }]);
  assert.deepEqual(stepTargets(multiline, 'FIXTURE', 4).map(item => item.name), ['SECOND']);
  assert.deepEqual(stepTargets(multiline, 'FIXTURE', 5), []);
});

test('DAP presents exact candidates for the paused line and publishes the selected leased callee source', async () => {
  const callerText = 'PROCEDURE OBSERVE IS\nBEGIN\n  FIXTURE.FIRST(); FIXTURE.SECOND();\nEND;\n';
  const caller = { ...routine, sourceHash: createHash('sha256').update(callerText).digest('hex') };
  const calleeText = 'PROCEDURE SECOND IS\nBEGIN\n  NULL;\nEND;\n';
  const second = { ...routine, name: 'SECOND', sourceHash: createHash('sha256').update(calleeText).digest('hex') };
  const first = { ...routine, name: 'FIRST' };
  const calls = [];
  const run = setup({
    async resolveStepTargets(names) { calls.push(['resolve', ...names]); return [first, second]; },
    async stepIntoTarget(name) {
      calls.push(['select', name]);
      return { ...stopped(second), stepTarget: true, callee: { target: second, source: calleeText } };
    },
    async forceStepInto() { calls.push(['force']); return stopped(); }
  }, { source: callerText, routine: caller });
  try {
    await run.start();
    run.send('configurationDone');
    const pick = run.send('rocketbrain/stepTargets');
    await run.settled();
    const { targets, suspension } = run.answer(pick).body;
    assert.deepEqual(targets.map(target => target.name), ['FIRST', 'SECOND']);
    const stale = run.send('rocketbrain/smartStepInto', { name: 'SECOND', suspension: suspension - 1 });
    const chosen = run.send('rocketbrain/smartStepInto', { name: 'SECOND', suspension });
    await run.settled();
    assert.equal(run.answer(stale).success, false);
    assert.equal(run.answer(chosen).success, true);
    const stack = run.send('stackTrace', { threadId: 1 });
    await run.settled();
    const [frame] = run.answer(stack).body.stackFrames;
    assert.equal(frame.name, 'FIXTURE.SECOND');
    assert.equal(frame.source.name, 'FIXTURE.SECOND.sql');
    const loaded = run.send('source', { sourceReference: frame.source.sourceReference });
    run.send('rocketbrain/forceStepInto');
    await run.settled();
    assert.equal(run.answer(loaded).body.content, calleeText);
    assert.deepEqual(calls, [['resolve', 'FIRST', 'SECOND'], ['select', 'SECOND'], ['force']]);
  } finally { run.adapter.dispose(); }
});

test('DAP attach uses the already started target without accepting external IDs or launching another routine', async () => {
  let attached = 0;
  const run = setup({
    async start() { assert.fail('Attach must not invoke another target.'); },
    async attachStartedTarget(...args) {
      assert.deepEqual(args, []);
      attached++;
      return stopped();
    }
  }, { request: 'attach' });
  try {
    run.send('initialize');
    const wrong = run.send('launch');
    const attach = run.send('attach', { debugId: 'foreign-id', processId: 42 });
    await run.settled();
    assert.equal(run.answer(wrong).success, false);
    assert.equal(run.answer(attach), undefined);
    assert.equal(attached, 1);
    const done = run.send('configurationDone');
    await run.settled();
    assert.equal(run.answer(done).success, true);
    assert.equal(run.answer(attach).success, true);
    const repeated = run.send('attach');
    await run.settled();
    assert.equal(run.answer(repeated).success, false);
    assert.equal(attached, 1);
  } finally { run.adapter.dispose(); }
});

test('Oracle typed evaluation only compiles bounded calls-free expressions and unambiguous declarations', () => {
  assert.deepEqual(parseExpression('NOT (a >= 1.25 AND b IS NULL)'), [
    ['VARIABLE', 'A'], ['NUMBER', '1.25'], ['GE', null], ['VARIABLE', 'B'], ['IS_NULL', null], ['AND', null], ['NOT', null]
  ]);
  assert.deepEqual(parseExpression("'a''b' || '\uD55C'"), [['CHAR', "a'b"], ['CHAR', '\uD55C'], ['CONCAT', null]]);
  for (const unsupported of ['v + schema.fun()', 'v := 10', 'SELECT 1', 'v/*comment*/+1', 'a.b.c', 'a.b(1)', 'a."b"',
    'a; b', '('.repeat(13) + '1' + ')'.repeat(13)]) {
    assert.throws(() => parseExpression(unsupported), { code: 'invalid-expression' });
  }
  const source = 'FUNCTION SAMPLE(p IN NUMBER, q OUT VARCHAR2) RETURN NUMBER IS\n' +
    'a NUMBER(18, 4); b CONSTANT VARCHAR2(50) := q\'[TEST DECLARE]\';\n' +
    'c local_column%TYPE; d VARCHAR2(15); BEGIN FOR d IN 1..2 LOOP NULL; END LOOP; RETURN a; END;';
  assert.deepEqual([...declaredScalars(source)], [['P', 'NUMBER'], ['Q', 'VARCHAR2'], ['A', 'NUMBER'], ['B', 'VARCHAR2']]);
  assert.deepEqual([...declaredScalars(source.replace('RETURN a;', 'DECLARE a VARCHAR2(10); BEGIN NULL; END; RETURN a;'))], []);
});

test('Oracle scalar declarations expose one field of a simple local PL/SQL RECORD at a time', () => {
  assert.deepEqual(parseExpression('v_state . amount + v_state.tax'), [
    ['VARIABLE', 'V_STATE.AMOUNT'], ['VARIABLE', 'V_STATE.TAX'], ['ADD', null]
  ]);
  const source = 'PROCEDURE SAMPLE(p IN NUMBER) IS\n' +
    'TYPE state_t IS RECORD (amount NUMBER(18, 4), label VARCHAR2(10) := f(1, 2), ref table_x.column_x%TYPE);\n' +
    'v_state state_t; v_external owner.state_t; v_row other_table%ROWTYPE;\n' +
    'v_shadowed state_t; BEGIN FOR v_shadowed IN 1..2 LOOP NULL; END LOOP; END;';
  assert.deepEqual([...declaredScalars(source)], [
    ['P', 'NUMBER'], ['V_STATE.AMOUNT', 'NUMBER'], ['V_STATE.LABEL', 'VARCHAR2']
  ]);
  assert.deepEqual([...declaredScalars(source.replace('BEGIN FOR', 'BEGIN DECLARE v_state NUMBER; BEGIN NULL; END; FOR'))], []);
});

test('Oracle scalar declarations and binds preserve date time and BOOLEAN null without converting text', () => {
  const source = 'PROCEDURE SAMPLE IS\nTYPE r_t IS RECORD (d DATE, b BOOLEAN); r r_t; when_due DATE; ready BOOLEAN; BEGIN NULL; END;';
  assert.deepEqual([...declaredScalars(source)], [['R.D', 'DATE'], ['R.B', 'BOOLEAN'], ['WHEN_DUE', 'DATE'], ['READY', 'BOOLEAN']]);
  assert.deepEqual(parseExpression("r.d > DATE '2026-11-30'"), [
    ['VARIABLE', 'R.D'], ['DATE', '2026-11-30T00:00:00'], ['GT', null]
  ]);
  assert.deepEqual(scalarOperand('DATE', ' 2026-11-30T14:15:16'), ['DATE', '2026-11-30T14:15:16']);
  assert.deepEqual(scalarOperand('BOOLEAN', 'FALSE'), ['FALSE', null]);
  assert.deepEqual(scalarOperand('BOOLEAN', null), ['BOOLEAN_NULL', null]);
  assert.throws(() => scalarOperand('BOOLEAN', '1'), { code: 'invalid-expression' });
  assert.throws(() => scalarOperand('DATE', '-0001-12-31T01:00:00'), { code: 'invalid-expression' });
  assert.throws(() => parseExpression("DATE '30-NOV-26'"), { code: 'invalid-expression' });
});

test('Oracle evaluate and quick-evaluate use the typed DATE path for an unselected local name', async () => {
  const typedSource = 'PROCEDURE OBSERVE IS\n  v_start DATE;\nBEGIN\n  NULL;\nEND;\n';
  const run = setup({
    async readScalar() { assert.fail('Default Probe formatting loses the time on a DATE read.'); },
    async evaluateScalarExpression(expression) {
      assert.equal(expression, 'v_start');
      return { kind: 'value', type: 'DATE', value: '2026-11-30T14:15:16' };
    }
  }, { source: typedSource, routine: { ...routine, sourceHash: createHash('sha256').update(typedSource).digest('hex') } });
  try {
    await run.start();
    run.send('configurationDone');
    await run.settled();
    const input = run.send('evaluate', { expression: 'v_start', context: 'watch' });
    const quick = run.send('evaluate', { expression: 'v_start', context: 'hover' });
    await run.settled();
    const expected = { result: '2026-11-30T14:15:16', variablesReference: 0 };
    assert.deepEqual(run.answer(input).body, expected);
    assert.deepEqual(run.answer(quick).body, expected);
  } finally { run.adapter.dispose(); }
});

test('Oracle expression declarations follow the selected named package member line', () => {
  const source=[
    'PACKAGE BODY SAMPLE AS',
    '  FUNCTION FIRST(v_shared IN NUMBER) RETURN NUMBER IS',
    '    x NUMBER := 0;',
    '  BEGIN',
    '    RETURN v_shared + x;',
    '  END FIRST;',
    '  FUNCTION SECOND(v_shared IN VARCHAR2) RETURN VARCHAR2 IS',
    '    y VARCHAR2(12);',
    '  BEGIN',
    '    RETURN v_shared || y;',
    '  END SECOND;',
    'END SAMPLE;'
  ].join('\n');
  assert.deepEqual([...declaredScalars(source,5)],[['V_SHARED','NUMBER'],['X','NUMBER']]);
  assert.deepEqual([...declaredScalars(source,8)],[['V_SHARED','VARCHAR2']]);
  assert.deepEqual([...declaredScalars(source,10)],[['V_SHARED','VARCHAR2'],['Y','VARCHAR2']]);
  assert.deepEqual([...declaredScalars(source,12)],[]);
  assert.deepEqual([...declaredScalars(source.replace('END SECOND;', 'END SECOND; BEGIN NULL;'),11)],[]);
  assert.deepEqual([...declaredScalars(source.replace('END FIRST;\n  FUNCTION SECOND', 'END FIRST; FUNCTION SECOND'),6)],[]);
  assert.deepEqual([...declaredScalars(source.replace('END SECOND;','END;'),10)],[]);
  assert.deepEqual([...declaredScalars(source.replace('RETURN v_shared || y;', 'DECLARE y NUMBER; BEGIN NULL; END;'),10)],[]);
});

test('Oracle package step candidates require unique PL/Scope call coordinates and a real PL/SQL body', () => {
  const source = [
    'PACKAGE BODY P AS',
    '  FUNCTION BUMP(n IN NUMBER) RETURN NUMBER IS',
    '  BEGIN',
    '    RETURN n+1;',
    '  END BUMP;',
    '  PROCEDURE RUN IS',
    '    n NUMBER := 3;',
    '  BEGIN',
    '    n := BUMP(n);',
    '  END RUN;',
    'END;'
  ].join('\n');
  const exact = { name: 'BUMP', type: 'FUNCTION', column: 10, first: 2, definitionColumn: 12, last: 5, signature: 'a'.repeat(32) };
  assert.deepEqual(packageStepTargets(source, [exact], 9), [exact]);
  assert.deepEqual(packageStepTargets(source, [exact, { ...exact, column: 22 }], 9), []);
  assert.deepEqual(packageStepTargets(source, [{ ...exact, definitionColumn: 11 }], 9), []);
  assert.deepEqual(packageStepTargets(source.replace('NUMBER IS', 'NUMBER AS LANGUAGE JAVA;'), [exact], 9), []);
});

test('DAP finishes one paused expression before starting a queued continuation', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const run = setup({
    async evaluateScalarExpression() {
      await pending;
      return { kind: 'value', type: 'NUMBER', value: '16' };
    }
  });
  try {
    await run.start();
    run.send('configurationDone');
    const input = run.send('evaluate', { expression: '(VALUE + 1) * 2' });
    const resume = run.send('continue', { threadId: 1 });
    await run.settled();
    assert.equal(run.answer(input), undefined);
    assert.equal(run.answer(resume), undefined);
    assert.equal(run.latestEvent('continued'), undefined);
    release();
    await run.settled();
    assert.equal(run.answer(input).body.result, '16');
    assert.equal(run.answer(resume).body.allThreadsContinued, true);
  } finally { release(); run.adapter.dispose(); }
});
