'use strict';

const { createHash } = require('node:crypto');
const threadId = 1;
const sourceReference = 1;
const scalarName = /^[A-Za-z][A-Za-z0-9_$#]{0,127}$/;
const actions = new Map([['continue', 'resume'], ['next', 'stepOver'], ['stepIn', 'stepInto'], ['stepOut', 'stepOut']]);
const reason = new Map([
  ['reason_interpreter_starting','entry'], ['reason_breakpoint','breakpoint'],
  ['reason_exception','exception'], ['reason_handler','exception']
]);
const availableOnly = new Set(['invalid-line', 'breakpoint-rejected']);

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
  const breakpoints = new Map();
  let sequence = 0, suspension = 0, current, phase = 'initial', pendingLaunch, disposed = false, terminal = false;
  let stopTask;
  const packet = body => { if (!disposed) events.fire({ seq: ++sequence, ...body }); };
  const response = (request, body, message) => packet({ type: 'response', request_seq: request.seq,
    command: request.command, success: !message, ...(body !== undefined && { body }), ...(message && { message }) });
  const event = (name, body) => packet({ type: 'event', event: name, ...(body && { body }) });
  const ownLocation = location => location?.owner === routine.owner && location?.type === routine.type && location?.name === routine.name;
  const frameId = () => suspension * 2;
  const variablesId = () => frameId() + 1;
  const requirePause = () => {
    if (phase !== 'paused' || !current) throw Error('Pause the Oracle routine before inspecting it.');
  };
  function reportStop(observed) {
    if (terminal || disposed) return;
    if (observed?.kind !== 'paused') {
      finish();
      return;
    }
    current = observed;
    suspension++;
    phase = 'paused';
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
    event('terminated');
  }
  function stop() {
    stopTask ??= Promise.resolve().then(() => probe.stop()).finally(finish);
    return stopTask;
  }
  function next(action, advance = () => probe.step(action)) {
    requirePause();
    current = undefined;
    phase = 'running';
    event('continued', { threadId, allThreadsContinued: true });
    void Promise.resolve().then(advance).then(reportStop, async () => {
      if (!terminal) event('output', { category: 'stderr', output: 'Oracle debugging stopped before the requested step completed.\n' });
      await stop().catch(() => {});
    });
  }

  function targetSource(request) {
    return request?.sourceReference === sourceReference ||
      (typeof launch.sourcePath === 'string' && request?.path === launch.sourcePath);
  }

  async function putBreakpoints(args) {
    const requests = Array.isArray(args.breakpoints) ? args.breakpoints.slice(0, 256) : [];
    if (!targetSource(args.source)) return { breakpoints: requests.map(item =>
      ({ line: item.line, verified: false, message: 'Use the exact deployed Oracle routine source.' })) };
    if (!['configuring', 'paused'].includes(phase)) return { breakpoints: requests.map(item =>
      ({ line: item.line, source, verified: false, message: 'Breakpoints can be edited at the next Oracle suspension.' })) };

    const legal = item => Number.isInteger(item.line) && item.line > 0 && !item.condition &&
      !item.hitCondition && !item.logMessage && (item.column == null || item.column === 1);
    const wanted = new Set(requests.filter(legal).map(item => item.line));
    for (const line of breakpoints.keys()) {
      if (!wanted.has(line)) {
        await probe.removeBreakpoint(line);
        breakpoints.delete(line);
      }
    }

    const verified = [];
    for (const item of requests) {
      const result = { line: item.line, source, verified: false };
      if (!legal(item)) {
        verified.push({ ...result, message: 'Choose an executable line without a condition, hit count or log message.' });
        continue;
      }
      try {
        const breakpoint = breakpoints.get(item.line) || await probe.setBreakpoint(item.line);
        breakpoints.set(item.line, breakpoint);
        verified.push({ ...result, id: breakpoint.id, verified: true });
      } catch (error) {
        if (!availableOnly.has(error?.code)) throw error;
        verified.push({ ...result, message: 'The server did not confirm an executable breakpoint at this exact line.' });
      }
    }
    return { breakpoints: verified };
  }

  async function evaluate(expression, handle) {
    requirePause();
    if (handle !== undefined && handle !== frameId() || typeof expression !== 'string' || !scalarName.test(expression.trim())) {
      throw Error('Select one scalar name in the current Oracle frame.');
    }
    const value = await probe.readScalar(expression.trim().toUpperCase());
    if (value.kind === 'value') return value.value;
    if (value.kind === 'null') return 'NULL';
    return value.kind === 'missing' ? '<not in scope>' : '<value unavailable>';
  }

  async function handle(request) {
    const args = request.arguments || {};
    switch (request.command) {
      case 'initialize':
        if (phase !== 'initial') throw Error('The Oracle adapter is already initialized.');
        phase = 'waiting';
        return response(request, { supportsConfigurationDoneRequest: true, supportsTerminateRequest: true,
          supportsEvaluateForHovers: true, supportsLoadedSourcesRequest: true });
      case 'launch': {
        if (phase !== 'waiting') throw Error('This adapter accepts a single captured Oracle launch.');
        phase = 'starting';
        pendingLaunch = request;
        const initial = await probe.start(routine, launch.arguments || []);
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
        if (phase !== 'configuring' || !pendingLaunch) throw Error('The Oracle routine has no pending launch.');
        const initial = current;
        response(request);
        response(pendingLaunch);
        pendingLaunch = undefined;
        if (launch.stopOnEntry !== false) reportStop(initial);
        else {
          phase = 'paused';
          next('resume');
        }
        return;
      }
      case 'setBreakpoints':
        return response(request, await putBreakpoints(args));
      case 'setExceptionBreakpoints':
        return response(request, { breakpoints: [] });
      case 'source':
        if (!targetSource(args.source) && args.sourceReference !== sourceReference) throw Error('This Oracle source is unavailable.');
        return response(request, { content: launch.source, mimeType: 'text/x-sql' });
      case 'loadedSources':
        return response(request, { sources: [source] });
      case 'threads':
        return response(request, { threads: terminal ? [] : [{ id: threadId, name: 'Oracle routine' }] });
      case 'stackTrace': {
        requirePause();
        const place = current.location;
        if (!place || args.threadId !== threadId || args.startFrame > 0) return response(request, { stackFrames: [], totalFrames: 0 });
        const frame = { id: frameId(), name: place.owner + '.' + place.name, line: place.line, column: 1 };
        if (ownLocation(place)) frame.source = source;
        return response(request, { stackFrames: [frame], totalFrames: 1 });
      }
      case 'scopes':
        requirePause();
        if (args.frameId !== frameId() || !ownLocation(current.location)) return response(request, { scopes: [] });
        return response(request, { scopes: [{ name: 'Known scalars', variablesReference: variablesId(), expensive: false }] });
      case 'variables': {
        requirePause();
        if (args.variablesReference !== variablesId() || !ownLocation(current.location)) throw Error('The selected Oracle variables are unavailable.');
        const variables = [];
        for (const name of names) variables.push({ name, value: await evaluate(name, frameId()), variablesReference: 0 });
        return response(request, { variables });
      }
      case 'evaluate':
        return response(request, { result: await evaluate(args.expression, args.frameId), variablesReference: 0 });
      case 'rocketbrain/forceStepOver':
        requirePause();
        response(request);
        next('stepOver', () => probe.forceStepOver());
        return;
      case 'rocketbrain/forceRunToCursor': {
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
        next('resume', () => probe.forceRunToCursor(args.line));
        return;
      }
      case 'next':
      case 'stepIn':
      case 'stepOut':
      case 'continue':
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
        const ownsLaunch = pendingLaunch === request;
        if (request.command === 'launch' && terminal && !ownsLaunch) return;
        if (ownsLaunch) pendingLaunch = undefined;
        response(request, undefined, error?.name === 'OracleProbeError' ? error.message :
          (request.command === 'launch' ? 'The Oracle routine could not start under the debugger.' : error.message));
        if (ownsLaunch) await stop().catch(() => {});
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
