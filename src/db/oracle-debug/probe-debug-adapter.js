'use strict';

const { createHash } = require('node:crypto');
const { stepTargets } = require('./probe-step-targets');
const { breakpointProperties, breakpointOutcome } = require('./probe-breakpoint-properties');
const { declaredScalars, recordFields } = require('./probe-expression');
const threadId = 1;
const sourceReference = 1;
const scalarName = /^[A-Za-z][A-Za-z0-9_$#]{0,127}$/;
const scalarConstants = new Set(['NULL', 'TRUE', 'FALSE']);
const actions = new Map([['continue', 'resume'], ['next', 'stepOver'], ['stepIn', 'stepInto'], ['stepOut', 'stepOut']]);
const reason = new Map([
  ['reason_interpreter_starting','entry'], ['reason_breakpoint','breakpoint'],
  ['reason_exception','exception'], ['reason_handler','exception']
]);
const availableOnly = new Set(['invalid-line', 'breakpoint-rejected', 'breakpoint-conflict']);

function scalarText(value) {
  if (value.kind === 'value') return value.value;
  if (value.kind === 'null') return 'NULL';
  return value.kind === 'missing' ? '<not in scope>' : '<value unavailable>';
}

function makeOracleProbeAdapter(vscode, probe, launch) {
  const events = new vscode.EventEmitter();
  const { routine } = launch;
  const names = [...new Set(launch.variables || [])];
  if (typeof launch.source !== 'string' || !launch.source.length || Buffer.byteLength(launch.source) > 256 * 1024 ||
      createHash('sha256').update(launch.source).digest('hex') !== routine?.sourceHash ||
      names.length > 64 || names.some(name => typeof name !== 'string' || !scalarName.test(name))) {
    events.dispose();
    throw Error('Invalid captured Oracle routine source.');
  }
  const source = { name: routine.name + '.sql', ...(launch.sourcePath ? { path: launch.sourcePath } : { sourceReference }) };
  const types = declaredScalars(launch.source);
  const breakpoints = new Map();
  const temporaryBreakpoints = new Map();
  const callees = new Map();
  const records = new Map();
  const recordReferences = new Map();
  let sequence = 0, suspension = 0, current, phase = 'initial', pendingLaunch, disposed = false, terminal = false;
  let nextVariableReference = 1, scopeReference;
  let stopTask;
  let pausedOperations = Promise.resolve();
  let offered;
  const packet = body => { if (!disposed) events.fire({ seq: ++sequence, ...body }); };
  const response = (request, body, message) => packet({ type: 'response', request_seq: request.seq,
    command: request.command, success: !message, ...(body !== undefined && { body }), ...(message && { message }) });
  const event = (name, body) => packet({ type: 'event', event: name, ...(body && { body }) });
  const matches = (location, program) => location?.owner === program.owner && location?.type === program.type && location?.name === program.name;
  const ownLocation = location => matches(location, routine);
  const matchingCallee = location => [...callees.values()].reverse().find(callee => matches(location, callee.target));
  const frameId = () => suspension * 2;
  const requirePause = () => {
    if (phase !== 'paused' || !current) throw Error('Pause the Oracle routine before inspecting it.');
  };
  function retireTemporary(line) {
    temporaryBreakpoints.delete(line);
    launch.onTemporaryRetired?.(line);
  }

  function serializePaused(action) {
    const result = pausedOperations.then(action);
    pausedOperations = result.catch(() => {});
    return result;
  }

  function reportStop(observed) {
    if (terminal || disposed || stopTask) return;
    if (observed?.kind !== 'paused') {
      finish();
      return;
    }
    current = observed;
    suspension++;
    records.clear();
    recordReferences.clear();
    scopeReference = nextVariableReference++;
    phase = 'paused';
    offered = undefined;
    const callee = observed.callee;
    if (callee && callee.target.owner === routine.owner && matches(observed.location, callee.target) &&
        typeof callee.source === 'string' && Buffer.byteLength(callee.source) <= 1024 * 1024 &&
        createHash('sha256').update(callee.source).digest('hex') === callee.target.sourceHash &&
        ![...callees.values()].some(item => item.target.sourceHash === callee.target.sourceHash) && callees.size < 32) {
      const id = sourceReference + callees.size + 1;
      const definition = { name: callee.target.owner + '.' + callee.target.name + '.sql', sourceReference: id };
      callees.set(id, { ...callee, definition, types: declaredScalars(callee.source) });
      event('loadedSource', { reason: 'new', source: definition });
    }
    const temporary = observed.temporaryBreakpoint;
    if (temporary && temporaryBreakpoints.get(temporary.line)?.id === temporary.id) retireTemporary(temporary.line);
    const hitBreakpointIds = observed.breakpointId == null ? undefined : [observed.breakpointId];
    event('stopped', { reason: reason.get(observed.reason) || 'step', threadId,
      allThreadsStopped: true, ...(hitBreakpointIds && { hitBreakpointIds }) });
  }
  function finish() {
    if (terminal) return;
    terminal = true;
    phase = 'terminated';
    current = undefined;
    breakpoints.clear();
    temporaryBreakpoints.clear();
    callees.clear();
    records.clear();
    recordReferences.clear();
    offered = undefined;
    event('terminated');
  }
  function stop() {
    stopTask ??= Promise.resolve().then(() => probe.stop()).finally(finish);
    return stopTask;
  }
  async function advanceWithProperties(action, advance, cursorLine) {
    while (true) {
      const observed = await advance();
      if (stopTask || observed.kind !== 'paused' || observed.reason !== 'reason_breakpoint' ||
          !ownLocation(observed.location)) return observed;
      const point = breakpoints.get(observed.location.line);
      if (!point || point.id !== observed.breakpointId) return observed;
      let result;
      try {
        result = await breakpointOutcome(point, expression => probe.evaluateScalarExpression(expression, 0));
      } catch (error) {
        if (stopTask) return observed;
        if (probe.phase !== 'paused') throw error;
        event('output', { category: 'stderr',
          output: 'Could not evaluate the Oracle breakpoint properties on line ' + observed.location.line + ': ' + error.message + '\n' });
        return observed;
      }
      if (stopTask) return observed;
      if (result.output !== undefined) event('output', { category: 'console', output: result.output + '\n' });
      if (result.suspend) return observed;
      // A filtered breakpoint may coincide with a requested source step or cursor destination.
      if (action !== 'resume' || observed.location.line === cursorLine) {
        return { ...observed, reason: 'reason_line', breakpointId: null };
      }
    }
  }

  function next(action, advance = () => probe.step(action), cursorLine) {
    requirePause();
    const previous = current;
    current = undefined;
    phase = 'running';
    event('continued', { threadId, allThreadsContinued: true });
    void advanceWithProperties(action, advance, cursorLine).then(result => {
      if (action === 'smartStepInto' && result.kind === 'paused' && !result.stepTarget) {
        event('output', { category: 'console', output: 'The selected Oracle routine was not reached before this suspension.\n' });
      }
      reportStop(result);
    }, async error => {
      if (!terminal && action === 'smartStepInto' && probe.phase === 'paused' &&
          (error?.code === 'invalid-step-target' || availableOnly.has(error?.code))) {
        event('output', { category: 'stderr', output: error.message + '\n' });
        reportStop(previous);
        return;
      }
      if (!terminal) event('output', { category: 'stderr', output: 'Oracle debugging stopped before the requested step completed.\n' });
      await stop().catch(() => {});
    });
  }

  function targetSource(request) {
    return launch.sourcePath ? request?.path === launch.sourcePath : request?.sourceReference === sourceReference;
  }

  async function putBreakpoints(args) {
    const requests = Array.isArray(args.breakpoints) ? args.breakpoints.slice(0, 256) : [];
    if (args.sourceModified || !targetSource(args.source)) return { breakpoints: requests.map(item =>
      ({ line: item.line, verified: false, message: 'Use the exact deployed Oracle routine source.' })) };
    if (!['configuring', 'paused'].includes(phase)) return { breakpoints: requests.map(item =>
      ({ line: item.line, source, verified: false, message: 'Breakpoints can be edited at the next Oracle suspension.' })) };

    const wanted = new Set();
    const configurations = requests.map(item => {
      const line = item?.line;
      try {
        if (!Number.isInteger(line) || line < 1 || item.column != null && item.column !== 1 || wanted.has(line)) {
          throw Error('Choose one breakpoint per executable line.');
        }
        const properties = breakpointProperties(item);
        wanted.add(line);
        return { line, properties };
      } catch (error) { return { line, message: error.message }; }
    });
    for (const line of breakpoints.keys()) {
      if (!wanted.has(line)) {
        await probe.removeBreakpoint(line);
        breakpoints.delete(line);
      }
    }

    const verified = [];
    for (const { line, properties, message } of configurations) {
      const result = { line, source, verified: false };
      if (message) {
        verified.push({ ...result, message });
        continue;
      }
      try {
        const previous = breakpoints.get(line);
        const breakpoint = previous || await probe.setBreakpoint(line);
        const sameProperties = previous?.properties.condition === properties.condition &&
          previous.properties.hitCount === properties.hitCount && previous.properties.logMessage === properties.logMessage;
        breakpoints.set(line, { id: breakpoint.id, properties, hits: sameProperties ? previous.hits : 0 });
        if (temporaryBreakpoints.has(line)) retireTemporary(line);
        verified.push({ ...result, id: breakpoint.id, verified: true });
      } catch (error) {
        if (!availableOnly.has(error?.code)) throw error;
        verified.push({ ...result, message: 'The server did not confirm an executable breakpoint at this exact line.' });
      }
    }
    return { breakpoints: verified };
  }

  async function armReservedBreakpoints() {
    for (const line of launch.temporaryLines?.() || []) {
      if (!['configuring', 'paused'].includes(phase)) return;
      try {
        temporaryBreakpoints.set(line, await probe.setTemporaryBreakpoint(line));
      } catch (error) {
        if (!availableOnly.has(error?.code)) throw error;
        retireTemporary(line);
        event('output', { category: 'stderr', output: 'One-shot Oracle breakpoint on line ' + line + ': ' + error.message + '\n' });
      }
    }
  }

  async function evaluate(expression, handle) {
    requirePause();
    if (handle !== undefined && handle !== frameId() || typeof expression !== 'string' || !expression.trim() ||
        Buffer.byteLength(expression, 'utf8') > 1024) {
      throw Error('Choose a scalar expression in the current Oracle frame.');
    }
    const text = expression.trim(), name = text.toUpperCase();
    const simple = scalarName.test(text) && !scalarConstants.has(name);
    const declarations = ownLocation(current.location) ? (routine.type === 'PACKAGE BODY' ? declaredScalars(launch.source,current.location.line) : types) : matchingCallee(current.location)?.types;
    if (simple && declarations && recordFields(declarations, name).length > 0) {
      const fields = await probe.readRecord(name);
      if (!fields.length) throw Error('The Oracle record has no confirmed scalar fields in this frame.');
      let reference = recordReferences.get(name);
      if (!reference) {
        reference = nextVariableReference++;
        recordReferences.set(name, reference);
        records.set(reference, { name, fields });
      }
      return { result: 'RECORD', type: 'RECORD', variablesReference: reference, namedVariables: fields.length };
    }
    const value = simple && declarations?.get(name) !== 'DATE' ? await probe.readScalar(name) :
      await probe.evaluateScalarExpression(text);
    return { result: scalarText(value), variablesReference: 0 };
  }

  async function availableStepTargets() {
    requirePause();
    if (!ownLocation(current.location)) return { targets: [] };
    const calls = stepTargets(launch.source, routine.owner, current.location.line);
    const resolved = await probe.resolveStepTargets(calls.map(call => call.name));
    requirePause();
    const targets = calls.flatMap(call => {
      const program = resolved.find(item => item.name === call.name);
      return program ? [{ ...call, type: program.type, line: current.location.line }] : [];
    });
    for (const program of resolved) {
      if (program.packageName) targets.push({ name: program.name, type: program.type, column: program.column, line: current.location.line });
    }
    targets.sort((left, right) => left.column - right.column);
    offered = { suspension, names: new Set(targets.map(target => target.name)) };
    return { suspension, targets };
  }

  async function handle(request) {
    const args = request.arguments || {};
    switch (request.command) {
      case 'initialize':
        if (phase !== 'initial') throw Error('The Oracle adapter is already initialized.');
        phase = 'waiting';
        return response(request, { supportsConfigurationDoneRequest: true, supportsTerminateRequest: true,
          supportsEvaluateForHovers: true, supportsLoadedSourcesRequest: true, supportsConditionalBreakpoints: true,
          supportsHitConditionalBreakpoints: true, supportsLogPoints: true });
      case 'launch':
      case 'attach': {
        const attach = request.command === 'attach';
        if (phase !== 'waiting' || request.command !== (launch.request || 'launch')) {
          throw Error('This adapter accepts a single approved Oracle debug session.');
        }
        phase = 'starting';
        pendingLaunch = request;
        const initial = await (attach ? probe.attachStartedTarget() : probe.start(routine, launch.arguments || []));
        if (phase !== 'starting') return;
        if (initial.kind !== 'paused') {
          pendingLaunch = undefined;
          response(request);
          finish();
          return;
        }
        phase = 'configuring';
        current = initial;
        event('initialized');
        return;
      }
      case 'configurationDone': {
        return serializePaused(async () => {
          if (phase !== 'configuring' || !pendingLaunch) throw Error('The Oracle routine has no pending launch.');
          await armReservedBreakpoints();
          if (phase !== 'configuring' || !pendingLaunch) throw Error('The Oracle launch was stopped.');
          const initial = current;
          response(request);
          response(pendingLaunch);
          pendingLaunch = undefined;
          if (launch.stopOnEntry !== false) reportStop(initial);
          else {
            phase = 'paused';
            next('resume');
          }
        });
      }
      case 'setBreakpoints':
        return serializePaused(async () => response(request, await putBreakpoints(args)));
      case 'rocketbrain/setTemporaryBreakpoint':
        return serializePaused(async () => {
          requirePause();
          if (!Number.isInteger(args.line) || args.line < 1 || !targetSource(args.source) || typeof args.enabled !== 'boolean') {
            throw Error('Choose an executable line in the exact deployed Oracle routine source.');
          }
          if (args.enabled) temporaryBreakpoints.set(args.line, await probe.setTemporaryBreakpoint(args.line));
          else {
            await probe.removeTemporaryBreakpoint(args.line);
            temporaryBreakpoints.delete(args.line);
          }
          return response(request);
        });
      case 'setExceptionBreakpoints':
        return response(request, { breakpoints: [] });
      case 'source':
        if (callees.has(args.sourceReference)) {
          return response(request, { content: callees.get(args.sourceReference).source, mimeType: 'text/x-sql' });
        }
        if (!targetSource(args.source) && args.sourceReference !== sourceReference) throw Error('This Oracle source is unavailable.');
        return response(request, { content: launch.source, mimeType: 'text/x-sql' });
      case 'loadedSources':
        return response(request, { sources: [source, ...[...callees.values()].map(callee => callee.definition)] });
      case 'threads':
        return response(request, { threads: terminal ? [] : [{ id: threadId, name: 'Oracle routine' }] });
      case 'stackTrace': {
        requirePause();
        const place = current.location;
        if (!place || args.threadId !== threadId || args.startFrame > 0) return response(request, { stackFrames: [], totalFrames: 0 });
        const frame = { id: frameId(), name: place.owner + '.' + place.name, line: place.line, column: 1 };
        if (ownLocation(place)) frame.source = source;
        else frame.source = matchingCallee(place)?.definition;
        return response(request, { stackFrames: [frame], totalFrames: 1 });
      }
      case 'scopes':
        requirePause();
        if (args.frameId !== frameId() || !ownLocation(current.location)) return response(request, { scopes: [] });
        return response(request, { scopes: [{ name: 'Known variables', variablesReference: scopeReference, expensive: false }] });
      case 'variables': {
        return serializePaused(async () => {
          requirePause();
          const record = records.get(args.variablesReference);
          if (record) {
            if (args.filter === 'indexed') return response(request, { variables: [] });
            const start = args.start ?? 0, count = args.count ?? 0;
            if (!Number.isInteger(start) || start < 0 || !Number.isInteger(count) || count < 0) throw Error('Invalid Oracle record field range.');
            const fields = await probe.readRecord(record.name, true);
            if (fields.length !== record.fields.length || fields.some((field, index) =>
              field.path !== record.fields[index].path || field.type !== record.fields[index].type)) {
              throw Error('The selected Oracle record fields changed.');
            }
            const variables = fields.slice(start, count === 0 ? undefined : start + count).map(({ name, type, path, observed }) =>
              ({ name, type, value: scalarText(observed), evaluateName: path, variablesReference: 0 }));
            return response(request, { variables });
          }
          if (args.variablesReference !== scopeReference || !ownLocation(current.location)) throw Error('The selected Oracle variables are unavailable.');
          const variables = [];
          for (const name of names) {
            const { result: value, ...metadata } = await evaluate(name, frameId());
            variables.push({ name, value, ...metadata });
          }
          return response(request, { variables });
        });
      }
      case 'evaluate':
        return serializePaused(async () => response(request, await evaluate(args.expression, args.frameId)));
      case 'rocketbrain/stepTargets':
        return serializePaused(async () => response(request, await availableStepTargets()));
      case 'rocketbrain/smartStepInto': {
        await pausedOperations;
        requirePause();
        if (args.suspension !== suspension || offered?.suspension !== suspension || !offered.names.has(args.name)) {
          throw Error('Choose a routine from the current Oracle suspension.');
        }
        response(request);
        next('smartStepInto', () => probe.stepIntoTarget(args.name));
        return;
      }
      case 'rocketbrain/forceStepInto':
        await pausedOperations;
        requirePause();
        response(request);
        next('stepInto', () => probe.forceStepInto());
        return;
      case 'rocketbrain/forceStepOver':
        await pausedOperations;
        requirePause();
        response(request);
        next('stepOver', () => probe.forceStepOver());
        return;
      case 'rocketbrain/forceRunToCursor':
      case 'rocketbrain/runToCursor': {
        await pausedOperations;
        requirePause();
        if (!Number.isInteger(args.line) || args.line < 1 || !targetSource(args.source)) {
          throw Error('Choose an executable line in the exact deployed Oracle routine source.');
        }
        if (ownLocation(current.location) && current.location.line === args.line) return response(request);
        phase = 'checking-cursor';
        try { await probe.checkBreakpointLine(args.line); }
        finally { if (phase === 'checking-cursor') phase = 'paused'; }
        requirePause();
        response(request);
        const force = request.command === 'rocketbrain/forceRunToCursor';
        next('resume', () => force ? probe.forceRunToCursor(args.line) : probe.runToCursor(args.line), args.line);
        return;
      }
      case 'next':
      case 'stepIn':
      case 'stepOut':
      case 'continue':
        await pausedOperations;
        requirePause();
        if (args.threadId !== threadId) throw Error('Choose the paused Oracle routine thread.');
        response(request, request.command === 'continue' ? { allThreadsContinued: true } : undefined);
        next(actions.get(request.command));
        return;
      case 'disconnect':
      case 'terminate': {
        if (pendingLaunch) {
          response(pendingLaunch, undefined, 'The Oracle launch was stopped.');
          pendingLaunch = undefined;
        }
        await stop();
        return response(request);
      }
      default:
        throw Error('This Oracle debug action is unavailable.');
    }
  }

  return {
    onDidSendMessage: events.event,
    handleMessage(request) {
      if (disposed || request?.type !== 'request' || !Number.isInteger(request.seq)) return;
      void handle(request).catch(async error => {
        const ownsLaunch = pendingLaunch === request || request.command === 'configurationDone' && pendingLaunch;
        const opening = request.command === 'launch' || request.command === 'attach';
        if (opening && terminal && !ownsLaunch) return;
        if (ownsLaunch) {
          if (pendingLaunch !== request) response(pendingLaunch, undefined, 'The Oracle routine could not finish setting up breakpoints.');
          pendingLaunch = undefined;
        }
        response(request, undefined, error?.name === 'OracleProbeError' ? error.message :
          (opening ? 'The approved Oracle target could not open under the debugger.' : error.message));
        if (ownsLaunch || probe.phase === 'closed') await stop().catch(() => {});
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      events.dispose();
      void stop().catch(() => {});
    }
  };
}

module.exports = { makeOracleProbeAdapter };
