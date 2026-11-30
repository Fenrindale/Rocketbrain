'use strict';

const { createHash } = require('node:crypto');
const { OracleProbeError, approvedOrigin, ownedRoutine, validateIdentity, scalarBind, breakpointLine, identifier, plainString } = require('./probe-transport');
const { declaredScalars, parseExpression, recordFields, scalarOperand } = require('./probe-expression');
const { packageStepTargets } = require('./probe-step-targets');

const stepFlags = new Map([
  ['resume', 'none'],
  ['stepOver', 'break_next_line'],
  ['stepInto', 'break_any_call'],
  ['stepOut', 'break_any_return']
]);
const exitReasons = new Set(['reason_exit', 'reason_knl_exit']);
const pauseReasons = new Set([
  'reason_interpreter_starting', 'reason_breakpoint', 'reason_enter', 'reason_return', 'reason_finish',
  'reason_line', 'reason_interrupt', 'reason_exception', 'reason_handler'
]);
const stepReasons = new Set(['reason_line', 'reason_enter', 'reason_return', 'reason_finish']);
const recoverable = new Set(['invalid-line', 'breakpoint-rejected', 'breakpoint-conflict', 'invalid-variable', 'invalid-frame', 'outside-owner',
  'invalid-step-target', 'invalid-expression']);

const sameProgram = (location, program) => location?.owner === program?.owner &&
  location?.name === program?.name && location?.type === program?.type;
const routineKey = routine => routine.type + ':' + routine.name;
const sameLine = (candidate, anchor) => candidate.kind === 'paused' && candidate.stackDepth === anchor.stackDepth &&
  sameProgram(candidate.location, anchor.location) && candidate.location?.line === anchor.location?.line;

function limit(value, fallback, min, max) {
  const checked = value ?? fallback;
  if (!Number.isInteger(checked) || checked < min || checked > max) {
    throw new OracleProbeError('invalid-timeout', `Oracle Probe timeout must be between ${min} and ${max}.`);
  }
  return checked;
}

async function withDeadline(work, timeoutMs, signal) {
  const timeout = new AbortController();
  const active = signal ? AbortSignal.any([signal, timeout.signal]) : timeout.signal;
  const timer = setTimeout(() => timeout.abort(new OracleProbeError('timeout', 'The Oracle Probe operation exceeded its deadline.')), timeoutMs);
  let onAbort;
  try {
    const interrupted = new Promise((_, reject) => {
      onAbort = () => reject(active.reason);
      if (active.aborted) onAbort();
      else active.addEventListener('abort', onAbort, { once: true });
    });
    const result = Promise.resolve().then(() => {
      if (active.aborted) throw active.reason;
      return work({ signal: active, timeoutMs });
    });
    return await Promise.race([result, interrupted]);
  } finally {
    clearTimeout(timer);
    active.removeEventListener('abort', onAbort);
  }
}

function expectSuccess(result) {
  if (result?.status === 'success') return;
  if (result?.status === 'error_timeout') throw new OracleProbeError('timeout', 'Oracle Probe reported a timeout.');
  if (result?.status === 'error_communication') throw new OracleProbeError('communication', 'Oracle Probe lost communication with the debug target.');
  throw new OracleProbeError('protocol', 'Oracle Probe returned an unexpected operation status.');
}

function eventLocation(event, selected) {
  const program = event.program;
  if (!program || program.dblink || typeof program.owner !== 'string' || typeof program.name !== 'string' ||
      !identifier.test(program.owner) || !identifier.test(program.name) ||
      !(['PROCEDURE', 'FUNCTION'].includes(program.type) || program.type === 'PACKAGE BODY' && sameProgram(program, selected)) ||
      !Number.isInteger(event.line) || event.line <= 0) return null;
  return Object.freeze({ owner: program.owner, name: program.name, type: program.type, line: event.line });
}

class OracleProbeSession {
  #transport;
  #origin;
  #deadlines;
  #serverTimeoutSeconds;
  #sessionAbort = new AbortController();
  #targetAbort = new AbortController();
  #target;
  #controller;
  #attached = false;
  #busy = false;
  #opening = new Map();
  #running = new Set();
  #targetTask;
  #targetOutcome;
  #awaitingAttach;
  #attachTimer;
  #cleanupTask;
  #phase = 'idle';
  #event;
  #routine;
  #lineMap;
  #breakpoints = new Map();
  #temporaryBreakpoints = new Map();
  #stepFilters;
  #stepTargets = new Map();
  #calleeHashes = new Map();

  /**
   * @param {import('./probe-transport').OracleProbeJdbcTransport} transport
   * @param {import('./probe-transport').OracleOrigin} origin
   * @param {{commandTimeoutMs?: number, runTimeoutMs?: number, cleanupTimeoutMs?: number, serverTimeoutSeconds?: number, attachTimeoutMs?: number, skipStepInto?: string[]}} [options]
   */
  constructor(transport, origin, options = {}) {
    this.#transport = transport;
    this.#origin = approvedOrigin(origin);
    this.#deadlines = {
      command: limit(options.commandTimeoutMs, 10_000, 10, 60_000),
      run: limit(options.runTimeoutMs, 300_000, 10, 1_800_000),
      cleanup: limit(options.cleanupTimeoutMs, 2_000, 10, 10_000)
    };
    this.#serverTimeoutSeconds = limit(options.serverTimeoutSeconds, 60, 1, 300);
    const maximumAttach = this.#serverTimeoutSeconds * 1000;
    this.#deadlines.attach = limit(options.attachTimeoutMs, Math.min(45_000, maximumAttach - 200), 10, maximumAttach);
    const names = options.skipStepInto ?? [];
    if (!Array.isArray(names) || names.length > 64 || names.some(name => typeof name !== 'string' || !identifier.test(name))) {
      throw new OracleProbeError('invalid-step-filter', 'Oracle Step Into filters must be owned standalone routine names.');
    }
    this.#stepFilters = new Set(names);
  }

  get phase() { return this.#phase; }
  get outcome() { return this.#targetOutcome; }

  async start(routine, args = []) {
    const bindings = this.#begin(routine, args);
    try {
      const targetIdentity = await this.#open('target', 'openTarget');
      await this.#openController(targetIdentity);
      const serverId = await this.#prepareTarget(bindings);
      await this.#attachController(serverId);
      await this.#invokeTarget();
      return await this.#nextEvent(this.#rpc('controller', 'synchronize'));
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  async startForAttach(routine, args = []) {
    const bindings = this.#begin(routine, args);
    try {
      const targetIdentity = await this.#open('target', 'openTarget');
      const serverId = await this.#prepareTarget(bindings);
      const expiresAt = Date.now() + this.#deadlines.attach;
      this.#awaitingAttach = { targetIdentity, serverId };
      this.#phase = 'awaiting-attach';
      this.#attachTimer = setTimeout(() => { void this.stop(); }, this.#deadlines.attach);
      this.#attachTimer.unref();
      await this.#invokeTarget();
      return Object.freeze({ expiresAt, targetFinished: this.#targetTask.then(() => undefined) });
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  async attachStartedTarget() {
    this.#requirePhase('awaiting-attach');
    const { targetIdentity, serverId } = this.#awaitingAttach;
    this.#awaitingAttach = undefined;
    this.#phase = 'attaching';
    try {
      await this.#openController(targetIdentity);
      if (this.#targetOutcome) throw new OracleProbeError('target-ended', 'The approved Oracle target is no longer running.');
      await this.#attachController(serverId);
      const starting = await this.#nextEvent(this.#rpc('controller', 'synchronize'));
      if (starting.kind !== 'paused' || await this.#rpc('controller', 'targetRunning') !== true || this.#targetOutcome) {
        throw new OracleProbeError('target-ended', 'Oracle did not confirm the approved target is running.');
      }
      return starting;
    } catch (error) {
      await this.stop();
      throw error;
    } finally {
      clearTimeout(this.#attachTimer);
    }
  }

  #begin(routine, args) {
    this.#requirePhase('idle');
    this.#routine = ownedRoutine(routine, this.#origin.owner);
    if (!Array.isArray(args) || args.length > 64) throw new OracleProbeError('invalid-bind', 'Oracle debugging supports up to 64 scalar inputs.');
    const bindings = Object.freeze(Array.from(args, scalarBind));
    this.#phase = 'starting';
    return bindings;
  }

  async #openController(targetIdentity) {
    const controllerIdentity = await this.#open('controller', 'openController');
    if (targetIdentity.instance !== controllerIdentity.instance || targetIdentity.session === controllerIdentity.session) {
      throw new OracleProbeError('identity-mismatch', 'Oracle Probe requires two distinct JDBC sessions on the same Oracle instance.');
    }
    const source = await this.#rpc('controller', 'inspectSource', this.#routine);
    if (source?.sourceHash !== this.#routine.sourceHash ||
        this.#routine.specHash && source.specHash !== this.#routine.specHash) {
      throw new OracleProbeError('stale-source', 'The selected routine source has changed on the Oracle server.');
    }
    if (source.debuggable !== true) throw new OracleProbeError('no-debug-info', 'The deployed Oracle routine has no debug information.');
  }

  async #prepareTarget(bindings) {
    await this.#rpc('target', 'prepareRoutine', this.#routine, bindings);
    const serverId = await this.#rpc('target', 'initialize');
    if (!plainString(serverId, 512)) throw new OracleProbeError('protocol', 'Oracle Probe did not return a debug session identifier.');
    await this.#rpc('target', 'configureTimeout', this.#serverTimeoutSeconds);
    return serverId;
  }

  async #attachController(serverId) {
    await this.#rpc('controller', 'configureTimeout', this.#serverTimeoutSeconds);
    await this.#rpc('controller', 'attach', serverId);
    this.#attached = true;
  }

  async #invokeTarget() {
    await this.#rpc('target', 'arm');
    this.#targetTask = this.#runTarget();
  }

  async step(action) {
    if (!stepFlags.has(action)) throw new OracleProbeError('invalid-step', 'Choose a supported Oracle Probe step operation.');
    if (action === 'stepInto' && this.#stepFilters.size) return this.#whilePaused(() => this.#filteredStepInto());
    return this.#whilePaused(() => this.#advance(action));
  }

  forceStepInto() {
    return this.#whilePaused(async () => {
      const result = await this.#advance('stepInto');
      const entered = result.location;
      if (entered?.owner !== this.#origin.owner || sameProgram(entered, this.#routine)) return result;
      const observed = await this.#rpc('controller', 'inspectCallee', entered);
      if (!observed?.debuggable || typeof observed.source !== 'string') return result;
      const target = ownedRoutine({ ...entered, sourceHash: observed.sourceHash }, this.#origin.owner);
      this.#rememberCallee(target);
      this.#event = Object.freeze({ ...result, callee: { target, source: observed.source } });
      return this.#event;
    });
  }

  async #filteredStepInto() {
    const anchor = this.#event;
    let result = await this.#advance('stepInto');
    for (let skipped = 0; skipped < 16; skipped++) {
      if (!stepReasons.has(result.reason) || anchor.stackDepth == null || result.stackDepth <= anchor.stackDepth ||
          result.location?.owner !== this.#origin.owner || !this.#stepFilters.has(result.location.name)) break;
      result = await this.#advance('stepOut');
      if (!stepReasons.has(result.reason) || !sameLine(result, anchor) || result.reason === 'reason_finish' || skipped === 15) break;
      result = await this.#advance('stepInto');
    }
    return result;
  }

  resolveStepTargets(names) {
    return this.#whilePaused(async () => {
      this.#stepTargets.clear();
      if (!sameProgram(this.#event.location, this.#routine) || this.#event.stackDepth == null) return [];
      if (!Array.isArray(names) || names.length > 8 || names.some(name => typeof name !== 'string' || !identifier.test(name))) {
        throw new OracleProbeError('invalid-step-target', 'Choose an explicitly qualified routine from the current Oracle source line.');
      }
      for (const name of new Set(names)) {
        if (name === this.#routine.name) continue;
        for (const type of ['FUNCTION', 'PROCEDURE']) {
          const program = { owner: this.#routine.owner, name, type };
          const observed = await this.#rpc('controller', 'inspectSource', program);
          if (!observed?.debuggable) continue;
          const target = ownedRoutine({ ...program, sourceHash: observed.sourceHash }, this.#origin.owner);
          this.#stepTargets.set(name, target);
          break;
        }
      }
      if (this.#routine.type === 'PACKAGE BODY') {
        const body = await this.#packageBodySource();
        for (const candidate of await this.#packageCandidates(body.source, this.#event.location.line)) {
          this.#stepTargets.set(candidate.name, candidate);
        }
      }
      return [...this.#stepTargets.values()];
    });
  }

  async #packageBodySource() {
    const observed = await this.#rpc('controller', 'inspectCallee', this.#routine);
    if (!observed?.debuggable || observed.sourceHash !== this.#routine.sourceHash || observed.specHash !== this.#routine.specHash ||
        typeof observed.source !== 'string' || Buffer.byteLength(observed.source) > 1024 * 1024 ||
        createHash('sha256').update(observed.source).digest('hex') !== observed.sourceHash) {
      throw new OracleProbeError('invalid-step-target', 'The selected Oracle package body or specification changed.');
    }
    return observed;
  }

  async #packageCandidates(source, line) {
    const metadata = await this.#rpc('controller', 'packageStepTargets', this.#routine, line);
    const packageName = this.#routine.name;
    return packageStepTargets(source, metadata, line).map(candidate => ({
      ...candidate, name: packageName + '.' + candidate.name, packageName
    }));
  }

  stepIntoTarget(name) {
    return this.#whilePaused(async () => {
      const anchor = this.#event;
      const target = this.#stepTargets.get(name);
      if (!target || !sameProgram(anchor.location, this.#routine) || anchor.stackDepth == null) {
        throw new OracleProbeError('invalid-step-target', 'Choose a routine from the current Oracle suspension.');
      }
      const sibling = Boolean(target.packageName);
      const program = sibling ? this.#routine : target;
      const observed = sibling ? await this.#packageBodySource() : await this.#rpc('controller', 'inspectCallee', target);
      if (!observed?.debuggable || observed.sourceHash !== program.sourceHash) {
        throw new OracleProbeError('invalid-step-target', 'The selected Oracle routine source changed.');
      }
      if (sibling) {
        const candidates = await this.#packageCandidates(observed.source, anchor.location.line);
        if (!candidates.some(item => item.name === target.name && item.signature === target.signature &&
            item.column === target.column && item.first === target.first && item.last === target.last)) {
          throw new OracleProbeError('invalid-step-target', 'Oracle no longer confirms this exact package call.');
        }
      }
      const bits = await this.#executableLines(program);
      const last = Math.min(target.last ?? Infinity, bits.length * 8 - 1);
      let first = target.first ?? 1;
      while (first <= last && !breakpointLine(first, bits)) first++;
      if (first > last) throw new OracleProbeError('invalid-step-target', 'The selected Oracle routine has no executable line.');
      const assigned = sibling && (this.#breakpoints.get(first) || this.#temporaryBreakpoints.get(first));
      const point = assigned || { ...await this.#createBreakpoint(first, program), program };
      const privatePoint = assigned ? undefined : point;
      const caller = this.#breakpoints.get(anchor.location.line);
      const step = async () => {
        let observed = await this.#advance('stepOver', privatePoint);
        for (let check = 0; check < 16 && observed.reason === 'reason_line' && sameLine(observed, anchor); check++) {
          observed = await this.#advance('stepOver', privatePoint);
        }
        return observed;
      };
      // Probe can report the breakpoint again for the next operation on the same caller line.
      const result = caller && caller.id === anchor.breakpointId
        ? await this.#withMutedBreakpoints([caller], step) : await step();
      if (!this.#canChangeBreakpoints()) return result;
      if (privatePoint) expectSuccess(await this.#rpc('controller', 'deleteBreakpoint', point.id));
      if (result.breakpointId !== point.id && result.temporaryBreakpoint?.id !== point.id) return result;
      const direct = result.stackDepth === anchor.stackDepth + 1;
      if (direct && !sibling) this.#rememberCallee(target);
      this.#event = Object.freeze({ ...result, ...(privatePoint && { breakpointId: null, reason: 'reason_line' }),
        ...(direct && { stepTarget: true, ...(sibling ? { packageMember: target.name } : { callee: { target, source: observed.source } }) }) });
      return this.#event;
    });
  }

  forceStepOver() {
    return this.#whilePaused(() => this.#withoutSourceBreakpoints(undefined, () => this.#advance('stepOver')));
  }

  checkBreakpointLine(line) {
    return this.#whilePaused(() => this.#requireExecutableLine(line));
  }

  forceRunToCursor(line) {
    return this.#runToCursor(line, true);
  }

  runToCursor(line) {
    return this.#runToCursor(line, false);
  }

  #runToCursor(line, force) {
    return this.#whilePaused(async () => {
      await this.#requireExecutableLine(line);
      const current = this.#event.location;
      if (current?.owner === this.#routine.owner && current.name === this.#routine.name && current.type === this.#routine.type && current.line === line) return this.#event;
      const assigned = this.#breakpoints.get(line) || this.#temporaryBreakpoints.get(line);
      const cursor = assigned || await this.#createBreakpoint(line);
      const resume = () => this.#advance('resume', assigned ? undefined : cursor);
      const result = await (force ? this.#withoutSourceBreakpoints(cursor.id, resume) : resume());
      if (assigned || !this.#canChangeBreakpoints()) return result;

      expectSuccess(await this.#rpc('controller', 'deleteBreakpoint', cursor.id));
      if (result.breakpointId !== cursor.id) return result;
      this.#event = Object.freeze({ ...result, reason: 'reason_line', breakpointId: null });
      return this.#event;
    });
  }

  async setBreakpoint(line) {
    return this.#whilePaused(async () => {
      await this.#requireExecutableLine(line);
      if (this.#breakpoints.has(line)) return this.#breakpoints.get(line);
      const breakpoint = this.#temporaryBreakpoints.get(line) || await this.#createBreakpoint(line);
      this.#temporaryBreakpoints.delete(line);
      this.#breakpoints.set(line, breakpoint);
      return breakpoint;
    });
  }

  setTemporaryBreakpoint(line) {
    return this.#whilePaused(async () => {
      await this.#requireExecutableLine(line);
      if (this.#breakpoints.has(line)) {
        throw new OracleProbeError('breakpoint-conflict', 'An ordinary Oracle breakpoint is already set on this line.');
      }
      if (this.#temporaryBreakpoints.has(line)) return this.#temporaryBreakpoints.get(line);
      const breakpoint = await this.#createBreakpoint(line);
      this.#temporaryBreakpoints.set(line, breakpoint);
      return breakpoint;
    });
  }

  removeTemporaryBreakpoint(line) {
    return this.#whilePaused(async () => {
      const breakpoint = this.#temporaryBreakpoints.get(line);
      if (!breakpoint) return false;
      expectSuccess(await this.#rpc('controller', 'deleteBreakpoint', breakpoint.id));
      this.#temporaryBreakpoints.delete(line);
      return true;
    });
  }

  *#sourceBreakpoints() {
    yield* this.#breakpoints.values();
    yield* this.#temporaryBreakpoints.values();
  }

  async #requireExecutableLine(line) {
    this.#lineMap ??= await this.#executableLines(this.#routine);
    if (!breakpointLine(line, this.#lineMap)) throw new OracleProbeError('invalid-line', 'The selected Oracle source line is not executable.');
  }

  async #executableLines(routine) {
    const map = await this.#rpc('controller', 'lineMap', routine);
    if (['error_no_debug_info', 'error_bad_handle'].includes(map?.status)) {
      throw new OracleProbeError('breakpoint-rejected', 'Oracle Probe has no executable line map for this routine.');
    }
    expectSuccess(map);
    if (!(map.bits instanceof Uint8Array) || map.bits.length === 0 || map.bits.length > 32767) {
      throw new OracleProbeError('protocol', 'Oracle Probe returned an invalid executable line map.');
    }
    return Uint8Array.from(map.bits);
  }

  async #createBreakpoint(line, routine = this.#routine) {
    if (this.#breakpoints.size + this.#temporaryBreakpoints.size >= 256) {
      throw new OracleProbeError('breakpoint-rejected', 'The Oracle Probe session already has 256 breakpoints.');
    }
    const result = await this.#rpc('controller', 'setBreakpoint', routine, line);
    if (['error_illegal_line', 'error_bad_handle'].includes(result?.status)) {
      throw new OracleProbeError('breakpoint-rejected', 'Oracle Probe rejected the exact source breakpoint.');
    }
    expectSuccess(result);
    if (!Number.isInteger(result.id) || result.id <= 0 || [...this.#sourceBreakpoints()].some(item => item.id === result.id)) {
      throw new OracleProbeError('protocol', 'Oracle Probe did not confirm a unique breakpoint identifier.');
    }
    return Object.freeze({ id: result.id, line });
  }

  #canChangeBreakpoints() {
    return this.#phase === 'paused' && !this.#sessionAbort.signal.aborted && !this.#running.has('controller');
  }

  #withoutSourceBreakpoints(except, work) {
    return this.#withMutedBreakpoints([...this.#sourceBreakpoints()].filter(item => item.id !== except), work);
  }

  async #withMutedBreakpoints(breakpoints, work) {
    const muted = [];
    let restore = true;
    try {
      for (const breakpoint of breakpoints) {
        const result = await this.#rpc('controller', 'setBreakpointEnabled', breakpoint.id, false);
        if (['error_no_such_breakpt', 'error_idle_breakpt'].includes(result?.status)) {
          throw new OracleProbeError('breakpoint-toggle-rejected', 'Oracle Probe rejected temporary suppression of an owned breakpoint.');
        }
        expectSuccess(result);
        muted.push(breakpoint.id);
      }
      return await work();
    } catch (error) {
      // An interrupted RPC may still be in progress on the JDBC worker.
      restore = error?.code === 'breakpoint-toggle-rejected';
      throw error;
    } finally {
      if (restore && this.#canChangeBreakpoints()) {
        try {
          for (const id of muted) expectSuccess(await this.#rpc('controller', 'setBreakpointEnabled', id, true));
        } catch (cause) {
          throw new OracleProbeError('breakpoint-restore', 'Oracle Probe could not restore the suspended breakpoints. The debug session will close.', { cause });
        }
      }
    }
  }

  #advance(action, privateBreakpoint) {
    this.#phase = 'running';
    this.#event = undefined;
    this.#stepTargets.clear();
    return this.#nextEvent(this.#rpc('controller', 'advance', stepFlags.get(action)), privateBreakpoint);
  }

  async removeBreakpoint(line) {
    return this.#whilePaused(async () => {
      const breakpoint = this.#breakpoints.get(line);
      if (!breakpoint) return false;
      const result = await this.#rpc('controller', 'deleteBreakpoint', breakpoint.id);
      this.#breakpoints.delete(line);
      if (result?.status === 'error_stale_breakpt') throw new OracleProbeError('stale-source', 'Oracle Probe reported that the routine was redefined.');
      if (['error_no_such_breakpt', 'error_idle_breakpt'].includes(result?.status)) return false;
      expectSuccess(result);
      return true;
    });
  }

  async readScalar(name, frame = 0) {
    return this.#whilePaused(async () => {
      if (typeof name !== 'string' || !identifier.test(name.toUpperCase()) || !/^[\x20-\x7e]+$/.test(name)) {
        throw new OracleProbeError('invalid-variable', 'Choose one unquoted PL/SQL scalar name.');
      }
      this.#requireOwnedFrame(frame);
      return this.#readScalarValue(name.toUpperCase());
    });
  }

  async evaluateScalarExpression(expression, frame = 0) {
    return this.#whilePaused(async () => {
      const current = this.#requireOwnedFrame(frame);
      const operations = parseExpression(expression);
      const names = [...new Set(operations.filter(([op]) => op === 'VARIABLE').map(([, name]) => name))];
      const bound = new Map();
      if (names.length) {
        const types = await this.#frameScalars(current);
        for (const name of names) {
          const type = types.get(name);
          if (!type) throw new OracleProbeError('invalid-expression', 'A referenced variable or record field has no supported unambiguous scalar declaration.');
          const value = await this.#readScalarValue(name, type);
          if (!['null', 'value'].includes(value.kind)) {
            throw new OracleProbeError('invalid-expression', 'A referenced Oracle scalar is unavailable in this frame.');
          }
          bound.set(name, scalarOperand(type, value.kind === 'null' ? null : value.value));
        }
      }
      const instructions = operations.map(item => item[0] === 'VARIABLE' ? bound.get(item[1]) : item);
      return this.#rpc('controller', 'evaluateScalarExpression', instructions);
    });
  }

  async readRecord(name, includeValues = false, frame = 0) {
    return this.#whilePaused(async () => {
      const current = this.#requireOwnedFrame(frame);
      if (typeof name !== 'string' || !identifier.test(name)) {
        throw new OracleProbeError('invalid-variable', 'Choose one named PL/SQL record in the current frame.');
      }
      const fields = recordFields(await this.#frameScalars(current), name);
      if (!includeValues) return fields;
      const variables = [];
      for (const field of fields) {
        let observed = await this.#readScalarValue(field.path, field.type);
        if (observed.kind === 'value') {
          try {
            const [operation, value] = scalarOperand(field.type, observed.value);
            observed = { kind: 'value', value: field.type === 'BOOLEAN' ? operation : value };
          } catch (error) {
            if (error?.code !== 'invalid-expression') throw error;
            observed = { kind: 'unavailable' };
          }
        }
        variables.push({ ...field, observed });
      }
      return variables;
    });
  }

  async #frameScalars(current) {
    const isLaunchRoutine = sameProgram(current,this.#routine);
    const pinned = isLaunchRoutine ? this.#routine.sourceHash : this.#calleeHashes.get(routineKey(current));
    const observed = pinned && await this.#rpc('controller', 'inspectCallee', current);
    if (!observed?.debuggable || typeof observed.source !== 'string' || Buffer.byteLength(observed.source) > 1024 * 1024 ||
        observed.sourceHash !== pinned ||
        current.type === 'PACKAGE BODY' && (!isLaunchRoutine || observed.specHash !== this.#routine.specHash) ||
        createHash('sha256').update(observed.source).digest('hex') !== observed.sourceHash) {
      throw new OracleProbeError('invalid-expression', 'Oracle did not confirm the current source for typed scalar evaluation.');
    }
    return declaredScalars(observed.source,current.line);
  }

  #rememberCallee(target) {
    const key = routineKey(target);
    if (this.#calleeHashes.size < 32 || this.#calleeHashes.has(key)) this.#calleeHashes.set(key, target.sourceHash);
  }

  #requireOwnedFrame(frame) {
    if (frame !== 0) throw new OracleProbeError('invalid-frame', 'Oracle Probe can inspect only the current frame in this session.');
    if (this.#event.location?.owner !== this.#origin.owner) {
      throw new OracleProbeError('outside-owner', 'Scalar reads require a current PL/SQL frame owned by the selected Oracle login.');
    }
    return this.#event.location;
  }

  async #readScalarValue(name, type) {
    const result = await this.#rpc('controller', type === 'DATE' ? 'getDateValue' : 'getValue', name, 0);
    if (result?.status === 'error_nullvalue' || result?.status === 'success' && result.value === null) {
      return Object.freeze({ kind: 'null' });
    }
    if (['error_no_such_object', 'error_bogus_frame'].includes(result?.status)) return Object.freeze({ kind: 'missing' });
    if (['error_no_debug_info', 'error_unknown_type', 'error_indexed_table'].includes(result?.status)) return Object.freeze({ kind: 'unavailable' });
    expectSuccess(result);
    if (typeof result.value !== 'string' || Buffer.byteLength(result.value, 'utf8') > 32767) {
      throw new OracleProbeError('protocol', 'Oracle Probe returned an invalid scalar value.');
    }
    return Object.freeze({ kind: 'value', value: result.value });
  }

  stop() {
    if (this.#cleanupTask) return this.#cleanupTask;
    clearTimeout(this.#attachTimer);
    this.#awaitingAttach = undefined;
    const paused = this.#phase === 'paused' && !this.#busy;
    this.#phase = 'stopping';
    this.#cleanupTask = Promise.resolve().then(() => this.#cleanup(paused));
    this.#sessionAbort.abort(new OracleProbeError('stopped', 'The Oracle Probe session was stopped.'));
    return this.#cleanupTask;
  }

  #requirePhase(expected) {
    if (this.#phase !== expected || (expected === 'paused' && this.#busy)) {
      throw new OracleProbeError('invalid-phase', `Oracle Probe is ${this.#phase}; this action requires an idle ${expected} session.`);
    }
  }

  async #whilePaused(work) {
    this.#requirePhase('paused');
    this.#busy = true;
    try {
      return await work();
    } catch (error) {
      if (!recoverable.has(error?.code)) await this.stop();
      throw error;
    } finally {
      this.#busy = false;
    }
  }

  async #open(role, operation) {
    return withDeadline(deadline => {
      const opening = (async () => {
        const lease = await this.#transport[operation](this.#origin, deadline);
        if (!lease || typeof lease.close !== 'function') throw new OracleProbeError('protocol', 'The Oracle JDBC worker did not return a closeable lease.');
        if (deadline.signal.aborted) {
          if (lease !== this.#target && lease !== this.#controller) {
            await withDeadline(cleanup => lease.abort(cleanup), this.#deadlines.cleanup);
            await withDeadline(cleanup => lease.close(cleanup), this.#deadlines.cleanup);
          }
          return null;
        }
        if (role === 'target') this.#target = lease;
        else if (lease === this.#target) throw new OracleProbeError('identity-mismatch', 'The Oracle JDBC worker reused the target lease.');
        else this.#controller = lease;
        return validateIdentity(lease.identity, this.#origin);
      })();
      this.#opening.set(role, opening);
      return opening.finally(() => this.#opening.delete(role));
    }, this.#deadlines.command, this.#sessionAbort.signal);
  }

  #rpc(role, operation, ...args) {
    const lease = role === 'target' ? this.#target : this.#controller;
    const run = operation === 'callRoutine';
    const abort = run ? this.#targetAbort : this.#sessionAbort;
    return withDeadline(async deadline => {
      this.#running.add(role);
      try {
        return await lease[operation](...args, deadline);
      } catch (error) {
        if (error instanceof OracleProbeError) throw error;
        throw new OracleProbeError('transport', `The Oracle JDBC worker failed during ${operation}.`, { cause: error });
      } finally {
        this.#running.delete(role);
      }
    }, run ? this.#deadlines.run : this.#deadlines.command, abort.signal);
  }

  async #runTarget() {
    try {
      const result = await this.#rpc('target', 'callRoutine');
      const value = this.#routine.type === 'FUNCTION' ? scalarBind(result) : null;
      this.#targetOutcome = Object.freeze({ kind: 'finished', value });
    } catch (error) {
      this.#targetOutcome = Object.freeze({ kind: 'failed', error });
    }
    if (this.#phase === 'paused' || this.#phase === 'awaiting-attach') void this.stop();
    return this.#targetOutcome;
  }

  async #nextEvent(controllerTask, privateBreakpoint) {
    const next = await Promise.race([controllerTask, this.#targetTask]);
    if (next === this.#targetOutcome) return this.#finish(next);
    expectSuccess(next);
    if (typeof next.terminated !== 'boolean') throw new OracleProbeError('protocol', 'Oracle Probe returned invalid runtime information.');
    if (next.terminated || exitReasons.has(next.reason)) return this.#finish(await this.#targetTask);
    if (next.reason === 'reason_timeout') throw new OracleProbeError('timeout', 'Oracle Probe timed out while running the debug target.');
    if (!pauseReasons.has(next.reason)) throw new OracleProbeError('protocol', 'Oracle Probe did not report a supported suspension.');
    if (this.#targetOutcome) return this.#finish(this.#targetOutcome);
    if (this.#sessionAbort.signal.aborted) throw this.#sessionAbort.signal.reason;
    const location = eventLocation(next, this.#routine);
    const hit = next.reason === 'reason_breakpoint';
    const hitLine = hit && sameProgram(location, this.#routine) ? location.line : undefined;
    const candidate = this.#temporaryBreakpoints.get(hitLine);
    const temporaryBreakpoint = candidate?.id === next.breakpointId ? candidate : undefined;
    if (temporaryBreakpoint) {
      expectSuccess(await this.#rpc('controller', 'deleteBreakpoint', temporaryBreakpoint.id));
      this.#temporaryBreakpoints.delete(temporaryBreakpoint.line);
    }
    const stackDepth = Number.isInteger(next.stackDepth) && next.stackDepth >= 0 ? next.stackDepth : null;
    const confirmed = hit && privateBreakpoint && privateBreakpoint.line === location?.line &&
      sameProgram(location, privateBreakpoint.program || this.#routine) ? privateBreakpoint : this.#breakpoints.get(hitLine);
    const breakpointId = confirmed && confirmed.id === next.breakpointId ? confirmed.id : null;
    this.#event = Object.freeze({ kind: 'paused', reason: next.reason, location, stackDepth, breakpointId,
      ...(temporaryBreakpoint && { temporaryBreakpoint }) });
    this.#phase = 'paused';
    return this.#event;
  }

  async #finish(outcome) {
    const cleanup = await this.stop();
    if (outcome.kind === 'failed') throw outcome.error;
    return Object.freeze({ ...outcome, cleanup });
  }

  async #cleanup(paused) {
    const issues = [];
    const attempt = async (role, lease, operation, ...args) => {
      const interpreterCommand = operation === 'advance' || operation === 'detach';
      try {
        const response = await withDeadline(async deadline => {
          if (interpreterCommand) this.#running.add(role);
          try {
            return await lease[operation](...args, deadline);
          } finally {
            if (interpreterCommand) this.#running.delete(role);
          }
        }, this.#deadlines.cleanup);
        if (operation === 'advance') expectSuccess(response);
        return true;
      } catch {
        issues.push(`${role}.${operation}`);
        return false;
      }
    };
    const release = async (role, lease) => {
      const rolledBack = !this.#running.has(role) && await attempt(role, lease, 'rollback');
      const safeToClose = rolledBack || await attempt(role, lease, 'abort');
      return safeToClose && await attempt(role, lease, 'close');
    };
    for (const [role, pending] of this.#opening) {
      try {
        await withDeadline(() => pending, this.#deadlines.cleanup);
      } catch {
        issues.push(`${role}.open`);
      }
    }
    const target = this.#target;
    const controller = this.#controller;
    if (target && this.#running.has('target') && this.#targetTask) {
      if (paused && this.#attached && controller) await attempt('controller', controller, 'advance', 'abort_execution');
      if (this.#running.has('target')) await attempt('target', target, 'cancelRoutine');
    }
    const targetClosed = !target || await release('target', target);
    this.#targetAbort.abort(new OracleProbeError('stopped', 'The Oracle Probe target was stopped.'));
    if (controller) {
      if (this.#attached && targetClosed && !this.#running.has('controller')) {
        await attempt('controller', controller, 'detach');
      }
      await release('controller', controller);
    }
    this.#breakpoints.clear();
    this.#temporaryBreakpoints.clear();
    this.#stepTargets.clear();
    this.#calleeHashes.clear();
    this.#phase = 'closed';
    return Object.freeze({ complete: issues.length === 0, issues: Object.freeze(issues) });
  }
}

module.exports = { OracleProbeSession };
