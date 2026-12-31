// A stand-in for the debugger of Code OSS on the page of debug-window-page.js: programs that stop, step and print, and the breakpoints.

const window_ = globalThis;
const emitter = () => { const all = new Set(); const event = run => { all.add(run); return { dispose: () => all.delete(run) }; }; return { event, fire: value => { for (const run of [...all]) run(value); } }; };
const uriOf = path => ({ scheme: 'file', path, fsPath: path, toString: () => `file://${path}` });

export function createDebugger(say) {
  const events = Object.fromEntries(['willNew', 'didNew', 'didEnd', 'state', 'stack', 'points', 'watches', 'frame', 'thread', 'session', 'views'].map(name => [name, emitter()]));
  const sessions = [], watches = []; let seen = { session: undefined, thread: undefined, frame: undefined }, active = true, ids = 0, answers = {}, source = '';
  const breakpoints = [], methods = [], fields = [], exceptions = [], told = new Map();
  // A value: [text, type, children, changed]; children are [name, value] pairs.
  const made = (name, [value, type, inside, changed] = [], evaluateName = name) => ({ name, value, type, evaluateName, hasChildren: !!inside, valueChanged: !!changed, getId: () => `${name}:${ids++}`, available: value !== undefined,
    async getChildren() { return (inside ?? []).map(([child, data]) => made(child, data, /^\d+$/.test(child) ? `${evaluateName}[${child}]` : `${evaluateName}.${child}`)); }, async setVariable(text) { await say('setVariable', name, text); } });
  const expression = name => { const id = `watch-${ids++}`, item = { name, value: 'not available', available: false, hasChildren: false, valueChanged: false, getId: () => id, getChildren: async () => [],
    async evaluate(session, frame) { const found = frame?.data.values?.[item.name]; Object.assign(item, found ? { available: true, value: found[0], type: found[1], hasChildren: !!found[2], getChildren: () => made(item.name, found).getChildren() } : { available: false, value: `Cannot find ${item.name}`, hasChildren: false }); } }; return item; };
  const threadOf = (session, data) => {
    const thread = { session, threadId: data.id, name: data.name, get stopped() { return !!data.frames; }, reachedEndOfCallStack: true, stoppedDetails: { reason: 'breakpoint' }, getTopStackFrame: () => thread.getCallStack()[0] };
    const frames = (data.frames ?? []).map((frame, index) => ({ data: frame, thread, frameId: data.id * 1000 + index, name: frame.name, range: { startLineNumber: frame.line }, canRestart: !frame.library, source: { name: frame.file, uri: frame.library ? { scheme: 'jdt', path: frame.file, toString: () => `jdt:${frame.file}` } : uriOf(`/project/src/demo/${frame.file}`) },
      getId: () => `${session.getId()}:${data.id}:${index}`, restart: async () => say('restart', frame.name), forgetScopes() {}, async getScopes() { return (frame.scopes ?? []).map(([name, children, expensive]) => ({ name, expensive: !!expensive, getChildren: async () => children.map(([child, value]) => made(child, value)) })); } }));
    for (const name of ['pause', 'continue', 'stepOut']) thread[name] = async () => say(name, data.name);
    return Object.assign(thread, { getCallStack: () => frames });
  };
  const focus = (frame, thread, session) => { seen = { frame, thread: thread ?? frame?.thread, session: session ?? frame?.thread.session ?? thread?.session ?? seen.session }; };
  const maker = {
    expression, uri: uriOf, breakpoints, methods, fields, exceptions, source: frame => frame.source.uri.scheme === 'file' ? source : undefined, setSource(text) { source = text; }, answer(values) { Object.assign(answers, values); }, command: name => answers[name],
    // A program appears; `threads` are the ones it shows while it is stopped.
    start(name, { run = false, quiet = false, type = 'rocketbrain-java', window, more } = {}) {
      const id = `session-${ids++}`, output = [], repl = emitter(), renamed = emitter(); let threads = [];
      const session = { configuration: { name, type, noDebug: run, ...window && { rocketbrainRunWindow: window }, ...more }, unresolvedConfiguration: undefined, state: 0, root: undefined, getId: () => id, getLabel: () => name, getAllThreads: () => threads, getReplElements: () => output, onDidChangeReplElements: repl.event, onDidChangeName: renamed.event,
        removeReplExpressions() { output.length = 0; repl.fire(); }, addReplExpression: async (frame, text) => say('repl', text), getDebugProtocolBreakpoint: id => told.get(id), async disconnect(restart, suspend) { await say('disconnect', restart, suspend); }, evaluate: async text => ({ body: { result: window_.evaluated?.(text) ?? `text of ${text}` } }),
        async customRequest(request, args) { await say(request, args); const answer = answers[args.action]; if (answer instanceof Error) throw answer; return { body: typeof answer === 'function' ? answer(args) : answer }; } };
      const program = { session, print(text, error = false) { const piece = `out-${ids++}`; output.push({ value: text, severity: error ? 3 : 1, getId: () => piece, toString: () => { program.reads++; return text; } }); repl.fire(); }, reads: 0,
        stop(list) { threads = list.map(data => threadOf(session, data)); session.state = 2; const thread = threads.find(item => item.stopped); focus(thread?.getTopStackFrame(), thread, session); events.state.fire(2); events.stack.fire(); events.frame.fire({ stackFrame: seen.frame, explicit: false, session }); },
        go(list = []) { threads = list.map(data => threadOf(session, { ...data, frames: undefined })); session.state = 3; focus(undefined, undefined, session); events.state.fire(3); events.stack.fire(); }, end() { threads = []; session.state = 0; sessions.splice(sessions.indexOf(session), 1); events.didEnd.fire({ session, restart: false }); events.state.fire(0); } };
      sessions.push(session); if (!quiet) { events.willNew.fire(session); session.state = 3; seen.session ??= session; events.didNew.fire(session); events.state.fire(3); } return program;
    },
  };
  const changed = event => events.points.fire(event);
  const model = { getSessions: () => [...sessions], getWatchExpressions: () => watches, areBreakpointsActivated: () => active, fetchCallstack: async () => undefined, getBreakpoints: ({ uri, lineNumber } = {}) => uri || lineNumber ? breakpoints.filter(item => (!uri || item.uri.toString() === uri.toString()) && (!lineNumber || item.lineNumber === lineNumber)) : breakpoints, getFunctionBreakpoints: () => methods, getDataBreakpoints: () => fields, getExceptionBreakpoints: () => exceptions,
    onDidChangeCallStack: events.stack.event, onDidChangeBreakpoints: events.points.event, onDidChangeWatchExpressions: events.watches.event };
  const view = { get focusedSession() { return seen.session; }, get focusedThread() { return seen.thread; }, get focusedStackFrame() { return seen.frame; }, onDidFocusStackFrame: events.frame.event, onDidFocusThread: events.thread.event, onDidFocusSession: events.session.event, onWillUpdateViews: events.views.event };
  const remove = (list, id) => { const gone = list.filter(item => id === undefined || [id].flat().includes(item.getId())); for (const item of gone) list.splice(list.indexOf(item), 1); changed({ removed: gone }); };
  // The service writes the list down after each change of its own. What a program takes away itself leaves the list alone.
  const keep = () => { maker.kept = [...breakpoints, ...methods, ...fields].map(item => item.getId()); };
  maker.spend = id => { for (const list of [breakpoints, methods, fields]) if (list.some(item => item.getId() === id)) remove(list, id); };
  maker.debug = { getModel: () => model, getViewModel: () => view, onWillNewSession: events.willNew.event, onDidNewSession: events.didNew.event, onDidEndSession: events.didEnd.event, onDidChangeState: events.state.event,
    async focusStackFrame(frame, thread, session) { focus(frame ?? thread?.getTopStackFrame(), thread, session); events.frame.fire({ stackFrame: seen.frame, explicit: true, session: seen.session }); }, async setBreakpointsActivated(value) { active = value; changed(); }, async stopSession(session) { await say('stopSession', session.getLabel()); },
    addWatchExpression(name) { watches.push(expression(name)); events.watches.fire(); }, renameWatchExpression(id, name) { watches.find(item => item.getId() === id).name = name; events.watches.fire(); }, removeWatchExpressions(id) { for (const item of [...watches]) if (id === undefined || item.getId() === id) watches.splice(watches.indexOf(item), 1); events.watches.fire(); },
    moveWatchExpression(id, to) { const from = watches.findIndex(item => item.getId() === id); watches.splice(to, 0, ...watches.splice(from, 1)); events.watches.fire(); }, async enableOrDisableBreakpoints(value, point) { await say('enable', point?.getId() ?? 'all', value); if (point) point.enabled = value; changed({ changed: [point] }); },
    async sendAllBreakpoints() { await say('sendAllBreakpoints'); }, async updateBreakpoints(uri, data) { for (const [id, values] of data) { await say('updateBreakpoint', id, JSON.parse(JSON.stringify(values))); Object.assign(breakpoints.find(item => item.getId() === id), values); } changed({ changed: breakpoints }); }, async updateDataBreakpoint(id, values) { Object.assign(fields.find(item => item.getId() === id), values); changed({}); }, async updateFunctionBreakpoint(id, values) { Object.assign(methods.find(item => item.getId() === id), values); changed({}); },
    async removeBreakpoints(id) { remove(breakpoints, id); keep(); }, async removeDataBreakpoints(id) { remove(fields, id); keep(); }, async removeFunctionBreakpoints(id) { remove(methods, id); keep(); }, addFunctionBreakpoint(values, id = `method-${ids++}`) { const item = { enabled: true, ...values, getId: () => id }; methods.push(item); void say('addMethod', values); changed({ added: [item] }); }, async addDataBreakpoint(values) { await say('addField', values); maker.field(values); changed({}); } };
  // What the running program answered about a breakpoint.
  maker.found = (id, verified, message = '') => { told.set(id, { verified, message }); changed({}); };
  maker.point = (line, more = {}) => { const id = `line-${line}`, uri = uriOf('/project/src/demo/Steps.java'), item = { uri, originalUri: uri, lineNumber: line, enabled: true, getId: () => id, getIdFromAdapter: () => undefined, ...more }; breakpoints.push(item); return item; };
  maker.field = values => { const id = `field-${ids++}`, item = { enabled: true, accessType: 'write', ...values, getId: () => id }; fields.push(item); return item; };
  return maker;
}
