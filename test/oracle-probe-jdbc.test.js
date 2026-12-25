'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const { execFile, fork } = require('node:child_process');
const { promisify } = require('node:util');
const { createHash } = require('node:crypto');
const { createOracleProbeJdbcTransport } = require('../src/db/oracle-debug/probe-jdbc');
const { OracleProbeSession } = require('../src/db/oracle-debug/probe-session');
const embedded = require('../src/db/oracle-debug/probe-worker-source.json');

const run = promisify(execFile);
const profile = { id: 'fixture', revision: 'revision-1', service: 'freepdb1', host: '127.0.0.1', port: 15210, user: 'APP',
  password: 'fixture-암호', driver: { sha256: 'b'.repeat(64) } };
const origin = { id: profile.id, service: profile.service, revision: profile.revision, owner: profile.user, container: 'FREEPDB1', database: 'FREE' };
const routine = { owner: 'APP', name: 'CALCULATE', type: 'FUNCTION', sourceHash: 'a'.repeat(64) };
const deadline = () => ({ signal: AbortSignal.timeout(10000), timeoutMs: 10000 });

function harness(t, overrides = {}) {
  const children = [], requests = [];
  t.after(async () => {
    await Promise.all(children.map(({ child, exit }) => { if (child.exitCode === null) child.kill(); return exit; }));
  });
  const transport = createOracleProbeJdbcTransport({
    async resolveProfile(id, revision, signal) {
      assert.equal(id, origin.id);
      assert.equal(revision, origin.revision);
      assert.equal(signal.aborted, false);
      return { ...profile, ...overrides.profile };
    },
    async startWorker() {
      const child = fork(path.join(__dirname, 'fixtures', 'oracle-probe-mock-worker.cjs'), [overrides.behavior ?? 'normal'],
        { stdio: ['pipe', 'pipe', 'ignore', 'ipc'], execArgv: [], windowsHide: true });
      child.on('message', request => requests.push({ worker: children.findIndex(item => item.child === child), ...request }));
      const exit = new Promise(resolve => child.once('close', resolve));
      children.push({ child, exit });
      return child;
    }
  });
  return { transport, requests, children };
}

test('Oracle Probe JDBC wire connects two scoped workers and carries typed runtime metadata', async t => {
  const { transport, children, requests } = harness(t);
  const session = new OracleProbeSession(transport, origin);
  const startup = await session.start(routine, [{ type: 'NUMBER', value: '17' }, { type: 'VARCHAR2', value: null }]);
  assert.equal(startup.reason, 'reason_interpreter_starting');
  assert.deepEqual(await session.setBreakpoint(8), { id: 1, line: 8 });
  const next = await session.step('stepOver');
  assert.deepEqual(next.location, { owner: 'APP', name: 'CALCULATE', type: 'FUNCTION', line: 8 });
  assert.equal(next.breakpointId, 1);
  assert.deepEqual(await session.readScalar('answer'), { kind: 'value', value: '42' });
  assert.equal(await session.removeBreakpoint(8), true);
  const finishing = session.step('resume');
  children[0].child.send('complete');
  assert.deepEqual(await finishing, { kind: 'finished', value: { type: 'NUMBER', value: '42' }, cleanup: { complete: true, issues: [] } });
  await Promise.all(children.map(({ exit }) => exit));
  assert.ok(requests.some(request => request.operation === 'prepare' && request.args.at(-1) === null));
  assert.ok(requests.some(request => request.operation === 'advance' && request.args[0] === 'break_next_line'));
  assert.equal(requests.filter(request => request.operation === 'open').length, 2);
  assert.equal(requests.filter(request => request.operation === 'close').length, 2);
  assert.ok(requests.every(request => !JSON.stringify(request).includes(profile.password)));
});

test('the JDBC bridge rejects arbitrary session IDs and consumes only its one-use target token', async t => {
  const { transport, requests } = harness(t);
  const target = await transport.openTarget(origin, deadline());
  const controller = await transport.openController(origin, deadline());
  try {
    await assert.rejects(controller.attach('someone-else', deadline()), { code: 'identity-mismatch' });
    const id = await target.initialize(deadline());
    await controller.attach(id, deadline());
    await assert.rejects(controller.attach(id, deadline()), { code: 'identity-mismatch' });
    assert.equal(requests.filter(request => request.operation === 'attach').length, 1);
    await assert.rejects(controller.setBreakpointEnabled(0, false, deadline()), { code: 'invalid-breakpoint' });
    assert.deepEqual(await controller.setBreakpointEnabled(9, false, deadline()), { status: 'error_no_such_breakpt' });
    assert.deepEqual(await controller.setBreakpointEnabled(1, true, deadline()), { status: 'success' });
  } finally {
    await target.rollback(deadline()); await target.close(deadline());
    await controller.rollback(deadline()); await controller.close(deadline());
  }
});

test('the JDBC bridge cancels a pending invocation using its target lease', async t => {
  const { transport, children, requests } = harness(t);
  const session = new OracleProbeSession(transport, origin);
  await session.start(routine);
  assert.deepEqual(await session.stop(), { complete: true, issues: [] });
  await Promise.all(children.map(({ exit }) => exit));
  const target = requests.filter(request => request.role === 'target');
  assert.equal(target.filter(request => request.operation === 'invoke').length, 1);
  assert.equal(target.filter(request => request.operation === 'cancel').length, 1);
  assert.ok(requests.some(request => request.role === 'controller' && request.operation === 'advance' && request.args[0] === 'abort_execution'));
});

test('the JDBC bridge rejects stale profiles, foreign endpoints, and invalid session identities', async t => {
  for (const change of [{ revision: 'old' }, { host: 'unapproved-host' }]) {
    const { transport, children } = harness(t, { profile: change });
    await assert.rejects(transport.openTarget(origin, deadline()), { code: 'profile' });
    assert.equal(children.length, 0);
  }
  const stale = harness(t, { behavior: 'stale-routine' });
  const session = new OracleProbeSession(stale.transport, origin);
  await assert.rejects(session.start(routine), { code: 'stale-source' });
  assert.equal(session.phase, 'closed');
  const foreign = harness(t, { behavior: 'wrong-pdb' });
  await assert.rejects(foreign.transport.openController(origin, deadline()), { code: 'identity-mismatch' });
  const invalid = harness(t, { behavior: 'malformed' });
  await assert.rejects(invalid.transport.openTarget(origin, deadline()), { code: 'protocol' });
});

const javaHome = process.env.ROCKETBRAIN_ORACLE_PROBE_JAVA_HOME;
const javaSource = path.resolve(__dirname, '../runtime/oracle-probe/ProbeWorker.java');
test('the embedded Oracle Probe worker matches its authoring source', async () => {
  const normalize = text => text.replaceAll('\r\n', '\n');
  assert.equal(normalize(embedded), normalize(await fs.readFile(javaSource, 'utf8')));
});

test('the Oracle Probe source compiles with the application JDBC driver loader on JDK 25', { skip: !javaHome, timeout: 30000 }, async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-probe-classes-'));
  try {
    const javac = path.join(javaHome, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac');
    await run(javac, ['--release', '25', '-d', directory, javaSource,
      path.resolve(__dirname, '../runtime/jdbc/DriverWorker.java')], { windowsHide: true });
    assert.ok((await fs.stat(path.join(directory, 'ProbeWorker.class'))).isFile());
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test('production Oracle Probe launch stages an exact driver and sanitizes its JDBC exception', { skip: !javaHome, timeout: 30000 }, async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-probe-driver-'));
  const bin = name => path.join(javaHome, 'bin', name + (process.platform === 'win32' ? '.exe' : ''));
  try {
    const classes = path.join(directory, 'classes');
    const jar = path.join(directory, 'approved.jar');
    await fs.mkdir(classes);
    await run(bin('javac'), ['--release', '25', '-d', classes, path.join(__dirname, 'fixtures', 'oracle-probe-fixture-driver', 'OracleDriver.java')], { windowsHide: true });
    await run(bin('jar'), ['--create', '--file', jar, '-C', classes, '.'], { windowsHide: true });
    const sha256 = createHash('sha256').update(await fs.readFile(jar)).digest('hex');
    // Whatever the driver leaves there, the folder of the worker is gone after the refusal.
    const own = path.join(directory, 'temp'), kept = ['TEMP', 'TMP', 'TMPDIR'].map(name => [name, process.env[name]]);
    await fs.mkdir(own);
    for (const [name] of kept) process.env[name] = own;
    t.after(() => { for (const [name, value] of kept) if (value === undefined) delete process.env[name]; else process.env[name] = value; });
    const connect = approved => createOracleProbeJdbcTransport({ resolveProfile: async () => ({ ...profile, javaHome, driver: { jar, sha256: approved } }) });
    await assert.rejects(connect('b'.repeat(64)).openTarget(origin, deadline()), { code: 'driver' });
    await assert.rejects(connect(sha256).openTarget(origin, deadline()), {
      code: 'worker', message: 'Oracle Probe call failed (ORA-01017).'
    });
    const left = async () => (await fs.readdir(own)).filter(name => name.startsWith('rocketbrain-'));
    for (let turn = 0; turn < 100 && (await left()).length; turn++) await new Promise(resolve => setTimeout(resolve, 50));
    assert.deepEqual(await left(), []);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});
