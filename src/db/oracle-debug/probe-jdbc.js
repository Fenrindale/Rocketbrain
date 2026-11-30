'use strict';

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { javaExecutable, copyJdbcDriverArtifact } = require('../jdbc');
const jdbcWorkerSource = require('../jdbc-worker-source.json');
const probeWorkerSource = require('./probe-worker-source.json');
const { OracleProbeError, approvedOrigin, identifier, ownedRoutine, scalarBind, valueReference, plainString, validateIdentity } = require('./probe-transport');
const { dateTime } = require('./probe-expression');

const protocol = 'RBPROBE1';
const maxFrame = 4 * 1024 * 1024;
const hash = /^[0-9a-f]{64}$/;
const serviceName = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const error = (code, message) => new OracleProbeError(code, message);
const encode = value => value === null ? '-' : Buffer.from(String(value), 'utf8').toString('base64');
const workerFailures = new Map([
  ['stale-source', ['stale-source', 'The deployed Oracle routine source or arguments changed.']],
  ['package-signature', ['package-signature', 'Choose a public, non-overloaded Oracle package procedure with positional IN NUMBER or VARCHAR2 arguments.']],
  ['no-debug-info', ['no-debug-info', 'The deployed Oracle routine has no debug information.']],
  ['expression', ['invalid-expression', 'Oracle rejected the scalar expression.']],
  ['expression-types', ['invalid-expression', 'Use compatible declared scalar types for each Oracle operator.']],
  ['expression-range', ['invalid-expression', 'The Oracle scalar result or operand is out of range.']],
  ['expression-divide', ['invalid-expression', 'Oracle cannot divide by zero.']],
  ['expression-date', ['invalid-expression', 'The Oracle date is invalid or outside the supported range.']],
  ['identity', ['identity-mismatch', 'The Oracle session did not match the approved service, container, database and login.']],
  ['driver', ['driver', 'The approved JAR does not provide the Oracle Thin JDBC driver.']]
]);

function decode(encoded) {
  if (encoded === '-') return null;
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) throw error('protocol', 'Invalid Oracle Probe wire value.');
  return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(encoded, 'base64'));
}

function profileFor(origin, profile) {
  if (profile?.id !== origin.id || profile.revision !== origin.revision || profile.service !== origin.service ||
      profile.user !== origin.owner || profile.host !== '127.0.0.1' || !Number.isInteger(profile.port) || profile.port < 1 ||
      profile.port > 65535 || !serviceName.test(profile.service) || !plainString(profile.password, 1024) ||
      !hash.test(profile.driver?.sha256 || '')) {
    throw error('profile', 'Choose the approved loopback Oracle Thin profile and exact driver revision.');
  }
  return profile;
}

async function launchWorker(profile, deadline) {
  const java = await javaExecutable(profile.javaHome, 'Oracle Probe');
  deadline.signal.throwIfAborted();
  const directory = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rocketbrain-oracle-probe-'));
  const files = ['driver.jar', 'ProbeWorker.java', 'DriverWorker.java'];
  const cleanup = async () => {
    for (const name of files) await fs.unlink(path.join(directory, name)).catch(cause => { if (cause.code !== 'ENOENT') throw cause; });
    await fs.rmdir(directory);
  };
  try {
    const copied = await copyJdbcDriverArtifact(profile.driver.jar, path.join(directory, files[0]), deadline.signal);
    if (copied.sha256 !== profile.driver.sha256) throw error('driver', 'The Oracle JDBC driver bytes changed after approval.');
    await fs.writeFile(path.join(directory, files[1]), probeWorkerSource, { flag: 'wx', mode: 0o600 });
    await fs.writeFile(path.join(directory, files[2]), jdbcWorkerSource, { flag: 'wx', mode: 0o600 });
    deadline.signal.throwIfAborted();
    const allowed = new Set(['SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL']);
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => allowed.has(name.toUpperCase())));
    const child = spawn(java.executable, ['-Xmx192m', '-XX:ActiveProcessorCount=2', '-Duser.home=.', '-Djava.io.tmpdir=.',
      '--class-path', '.', '--source', '25', files[1]], { cwd: directory, env, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'ignore'] });
    child.once('close', () => { void cleanup().catch(() => {}); });
    return child;
  } catch (failure) {
    await cleanup().catch(() => {});
    throw failure;
  }
}

function channel(child) {
  const pending = new Map();
  let id = 0;
  let closed = false;
  let stream = '';
  let killAfterClose;
  const abandon = () => { if (child.exitCode === null) child.kill(); };
  const fail = (failure, kill) => {
    if (closed) return;
    closed = true;
    for (const entry of pending.values()) entry.reject(failure);
    if (kill) abandon();
  };
  child.on('error', () => fail(error('worker', 'The Oracle JDBC worker could not start.'), true));
  child.stdin.on('error', () => fail(error('worker', 'The Oracle JDBC worker pipe closed.'), true));
  child.once('close', () => {
    clearTimeout(killAfterClose);
    fail(error('worker', 'The Oracle JDBC worker exited.'), false);
  });
  child.stdout.on('data', chunk => {
    if (closed) return;
    stream += chunk.toString('ascii');
    if (stream.length > maxFrame) { fail(error('protocol', 'The Oracle Probe response exceeds the wire limit.'), true); return; }
    try {
      for (let newline; (newline = stream.indexOf('\n')) >= 0;) {
        const line = stream.slice(0, newline).replace(/\r$/, '');
        stream = stream.slice(newline + 1);
        const [name, number, status, ...fields] = line.split('\t');
        const sequence = Number(number);
        if (name !== protocol || !Number.isSafeInteger(sequence) || String(sequence) !== number || sequence < 1 || sequence > id ||
            !['ok', 'error'].includes(status)) throw error('protocol', 'Unexpected Oracle Probe response.');
        const entry = pending.get(sequence);
        if (!entry) continue;
        if (status === 'error') {
          const code = fields.length === 1 ? decode(fields[0]) : null;
          const known = workerFailures.get(code);
          const message = /^ORA-\d{5}$/.test(code ?? '') ? 'Oracle Probe call failed (' + code + ').' : 'The Oracle JDBC worker rejected the operation.';
          entry.reject(known ? error(...known) : error('worker', message));
        } else entry.resolve(fields.map(decode));
      }
    } catch { fail(error('protocol', 'The Oracle JDBC worker sent a malformed response.'), true); }
  });

  function request(operation, values, { signal, timeoutMs }) {
    if (closed || pending.size >= 8) return Promise.reject(error('worker', 'The Oracle JDBC worker is unavailable.'));
    if (signal.aborted) return Promise.reject(signal.reason);
    const number = ++id;
    const line = [protocol, number, operation, timeoutMs, ...values.map(encode)].join('\t') + '\n';
    if (line.length > maxFrame) return Promise.reject(error('protocol', 'The Oracle Probe request exceeds the wire limit.'));
    return new Promise((resolve, reject) => {
      const clear = () => { pending.delete(number); signal.removeEventListener('abort', cancel); };
      const cancel = () => { clear(); reject(signal.reason); };
      pending.set(number, { resolve(value) { clear(); resolve(value); }, reject(failure) { clear(); reject(failure); } });
      signal.addEventListener('abort', cancel, { once: true });
      child.stdin.write(line);
    });
  }

  async function close(deadline) {
    try { await request('close', [], deadline); }
    finally {
      child.stdin.end();
      killAfterClose = setTimeout(abandon, 500);
      killAfterClose.unref();
    }
  }
  return { request, close, abandon };
}

const names = routine => [routine.owner, routine.name, routine.type];
const number = value => value === null || !/^\d{1,10}$/.test(value) ? undefined : Number(value);

function runtime(fields) {
  const [status, reason, finished, line, depth, breakpoint, owner, name, type, dblink] = fields;
  if (status !== 'success') return { status };
  if (fields.length !== 10 || !['0', '1'].includes(finished)) throw error('protocol', 'Oracle Probe returned invalid runtime details.');
  return { status, reason, terminated: finished === '1', line: number(line), stackDepth: number(depth), breakpointId: number(breakpoint),
    ...(owner && name && type && { program: { owner, name, type, dblink } }) };
}

function targetLease(identity, wire, issue) {
  const request = wire.request;
  return {
    identity,
    async prepareRoutine(routine, args, deadline) {
      const program = ownedRoutine(routine, identity.user);
      if (!Array.isArray(args) || args.length > 64) throw error('invalid-bind', 'Choose up to 64 Oracle scalar inputs.');
      const sequence = program.sequence;
      if (sequence && sequence.reduce((total, call) => total + call.count, 0) !== args.length) {
        throw error('invalid-bind', 'The Oracle package call inputs changed.');
      }
      const version = sequence ? [program.sourceHash, program.specHash, sequence.length, ...sequence.flatMap(call => [call.entry, call.count])] :
        program.entry ? [program.sourceHash, program.entry, program.specHash] : [program.sourceHash];
      await request(sequence ? 'prepare-package-batch' : 'prepare', [...names(program), ...version, ...Array.from(args, bind => {
        const scalar = scalarBind(bind);
        return [scalar.type, scalar.value];
      }).flat()], deadline);
    },
    async initialize(deadline) {
      const [debugId] = await request('initialize', [], deadline);
      if (!plainString(debugId, 512)) throw error('protocol', 'Oracle Probe did not issue a debug identifier.');
      issue(debugId);
      return debugId;
    },
    async configureTimeout(seconds, deadline) { await request('timeout', [seconds], deadline); },
    async arm(deadline) { await request('arm', [], deadline); },
    async callRoutine(deadline) {
      const values = await request('invoke', [], deadline);
      return values.length ? scalarBind({ type: values[0], value: values[1] }) : null;
    },
    async cancelRoutine(deadline) { await request('cancel', [], deadline); },
    async rollback(deadline) { await request('rollback', [], deadline); },
    async abort(deadline) { await request('abort', [], deadline); },
    close: wire.close
  };
}

function controllerLease(identity, wire, authorize) {
  const request = wire.request;
  async function readValue(name, frame, operation, deadline) {
    if (typeof name !== 'string' || !valueReference.test(name) || frame !== 0) {
      throw error('invalid-variable', 'Choose an owned scalar in the current PL/SQL frame.');
    }
    const [status, value] = await request(operation, [name, frame], deadline);
    return { status, value };
  }
  async function inspect(program, includeText, deadline) {
    const [sourceHash, debuggable, source, specHash] =
      await request('inspect', [...names(program), ...(includeText ? ['source'] : [])], deadline);
    return sourceHash ? { sourceHash, debuggable: debuggable === 'true',
      ...(typeof source === 'string' && { source }), ...(typeof specHash === 'string' && { specHash }) } : null;
  }
  return {
    identity,
    async inspectSource(program, deadline) {
      return inspect(program, false, deadline);
    },
    async inspectCallee(program, deadline) {
      return inspect(program, true, deadline);
    },
    async packageStepTargets(program, line, deadline) {
      const body = ownedRoutine(program, identity.user);
      if (body.type !== 'PACKAGE BODY' || !Number.isInteger(line) || line < 1 || line > 10000) {
        throw error('invalid-step-target', 'Choose a call from the current package body line.');
      }
      const fields = await request('package-step-targets', [...names(body), body.sourceHash, body.specHash, line], deadline);
      if (fields.length % 7 !== 0 || fields.length > 64 * 7) throw error('protocol', 'Invalid Oracle package call metadata.');
      const candidates = [];
      for (let at = 0; at < fields.length; at += 7) {
        const [name, type, column, first, definitionColumn, last, signature] = fields.slice(at, at + 7);
        const coordinates = [column, first, definitionColumn, last].map(number);
        if (typeof name !== 'string' || !identifier.test(name) || !['FUNCTION','PROCEDURE'].includes(type) ||
            !coordinates.every(value => Number.isInteger(value) && value >= 1 && value <= 10000) ||
            coordinates[1] > coordinates[3] || !/^[a-f\d]{32}$/iu.test(signature ?? '')) {
          throw error('protocol', 'Invalid Oracle package call coordinates.');
        }
        candidates.push({ name, type, column: coordinates[0], first: coordinates[1], definitionColumn: coordinates[2],
          last: coordinates[3], signature });
      }
      return candidates;
    },
    async configureTimeout(seconds, deadline) { await request('timeout', [seconds], deadline); },
    async attach(debugId, deadline) { authorize(debugId); await request('attach', [debugId], deadline); },
    async targetRunning(deadline) {
      const [running] = await request('target-running', [], deadline);
      if (!['true', 'false'].includes(running)) throw error('protocol', 'Oracle Probe did not report target liveness.');
      return running === 'true';
    },
    async synchronize(deadline) { return runtime(await request('synchronize', [], deadline)); },
    async advance(flag, deadline) { return runtime(await request('advance', [flag], deadline)); },
    async lineMap(program, deadline) {
      const [status, bits] = await request('line-map', names(program), deadline);
      return { status, ...(bits && { bits: Buffer.from(bits, 'base64') }) };
    },
    async setBreakpoint(program, line, deadline) {
      const [status, id] = await request('set-breakpoint', [...names(program), line], deadline);
      return { status, id: number(id) };
    },
    async deleteBreakpoint(id, deadline) { return { status: (await request('delete-breakpoint', [id], deadline))[0] }; },
    async setBreakpointEnabled(id, enabled, deadline) {
      if (!Number.isInteger(id) || id < 1 || typeof enabled !== 'boolean') throw error('invalid-breakpoint', 'Choose a breakpoint owned by this Oracle session.');
      return { status: (await request('toggle-breakpoint', [id, enabled ? 1 : 0], deadline))[0] };
    },
    async getValue(name, frame, deadline) {
      return readValue(name, frame, 'get-value', deadline);
    },
    async getDateValue(name, frame, deadline) {
      return readValue(name, frame, 'get-date', deadline);
    },
    async evaluateScalarExpression(instructions, deadline) {
      if (!Array.isArray(instructions) || instructions.length < 1 || instructions.length > 48 ||
          instructions.some(item => !Array.isArray(item) || item.length !== 2 || !/^[A-Z0-9_]{2,16}$/.test(item[0]) ||
            item[1] !== null && (typeof item[1] !== 'string' || Buffer.byteLength(item[1]) > 4000))) {
        throw error('invalid-expression', 'Choose a bounded Oracle scalar expression.');
      }
      const fields = await request('evaluate', instructions.flat(), deadline);
      const [type, value] = fields;
      if (fields.length !== 2 || !['NUMBER', 'VARCHAR2', 'BOOLEAN', 'DATE', 'NULL'].includes(type) ||
          value !== null && (Buffer.byteLength(value) > 32767 || type === 'NULL' ||
            type === 'BOOLEAN' && !['TRUE', 'FALSE'].includes(value) || type === 'DATE' && !dateTime.test(value))) {
        throw error('protocol', 'Oracle Probe returned an invalid scalar expression result.');
      }
      return Object.freeze(value === null ? { kind: 'null', type } : { kind: 'value', type, value });
    },
    async detach(deadline) { await request('detach', [], deadline); },
    async rollback(deadline) { await request('rollback', [], deadline); },
    async abort(deadline) { await request('abort', [], deadline); },
    close: wire.close
  };
}

function createOracleProbeJdbcTransport({ resolveProfile, startWorker = launchWorker }) {
  const issued = new Map();
  async function open(requested, role, deadline) {
    const origin = approvedOrigin(requested);
    const profile = profileFor(origin, await resolveProfile(origin.id, origin.revision, deadline.signal));
    deadline.signal.throwIfAborted();
    const worker = await startWorker(profile, deadline);
    const wire = channel(worker);
    try {
      const values = await wire.request('open', [role, profile.port, origin.service, origin.container, origin.database, origin.owner, profile.password], deadline);
      if (values.length !== 6) throw error('protocol', 'The Oracle JDBC connection did not identify its physical session.');
      const [service, container, database, instance, user, session] = values;
      const identity = Object.freeze({ dialect: 'oracle', service, container, database, instance, user, session });
      validateIdentity(identity, origin);
      const route = JSON.stringify([origin, instance]);
      if (role === 'target') {
        let owned;
        worker.once('close', () => { if (issued.get(owned)?.worker === worker) issued.delete(owned); });
        return Object.freeze(targetLease(identity, wire, id => {
          if (owned || issued.has(id) || issued.size >= 64) throw error('protocol', 'Oracle Probe must issue a distinct owned target identifier.');
          owned = id;
          issued.set(id, { route, worker, session });
        }));
      }
      return Object.freeze(controllerLease(identity, wire, id => {
        const record = issued.get(id);
        if (!record || record.route !== route || record.session === session) {
          throw error('identity-mismatch', 'The Oracle Probe identifier does not belong to this connection pair.');
        }
        issued.delete(id);
      }));
    } catch (failure) {
      wire.abandon();
      throw failure;
    }
  }
  return Object.freeze({ openTarget: (origin, deadline) => open(origin, 'target', deadline),
    openController: (origin, deadline) => open(origin, 'controller', deadline) });
}

module.exports = { createOracleProbeJdbcTransport };
