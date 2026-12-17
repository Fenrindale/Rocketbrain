'use strict';

const { randomUUID } = require('node:crypto');
const { ProgramConsole } = require('./debug-console');

// A run whose program is no Java program of the debug engine: a build tool, a package manager, a script or a JAR file. It is a
// session like any other, so the Run tool window shows its console, its end and its buttons.

const PROCESS_TYPE = 'rocketbrain-process', TOKEN = '__rocketbrainProcess', OWNER = 'rocketbrainConfiguration', WINDOW = 'rocketbrainRunWindow';

// Work done here that shows in the Run tool window like a program: `task` gets `write(text, category)` and a stop signal and
// gives back an exit code.
class TaskProgram {
  constructor(task, { output, closed }) {
    this.args = ['task']; this.finished = false; this.closed = closed; this.controller = new AbortController();
    const write = (text, category = 'stdout') => { if (!this.finished) output(category, text); };
    Promise.resolve().then(() => task({ write, signal: this.controller.signal }))
      .then(code => this.end(Number.isInteger(code) ? code : 0), error => { write(`${error?.message || error}\n`, 'stderr'); this.end(1); });
  }
  end(code) { if (this.finished) return; this.finished = true; this.closed(code); }
  get pid() { return undefined; }
  started() { return Promise.resolve(undefined); }
  input() { return false; }
  endInput() {}
  feed(stream) { stream.destroy?.(); }
  async stop() { this.controller.abort(); }
  kill() { this.controller.abort(); this.end(1); }
}

class ProcessSession {
  constructor(vscode, program, { done = () => {}, start } = {}) {
    this.emitter = new vscode.EventEmitter(); this.onDidSendMessage = this.emitter.event;
    this.program = program; this.done = done; this.sequence = 1;
    this.console = new ProgramConsole({ encoding: program.encoding, options: program.options, send: message => this.send(message), write: message => this.launched(message),
      done: () => this.dispose(), ...(start && { start }) });
    // Nothing but the program itself tells its end.
    this.console.detached = this.console.engineGone = true;
  }
  send(message) {
    if (this.disposed) return;
    if (message.type === 'event' && message.event === 'exited') this.code = message.body.exitCode;
    this.emitter.fire({ ...message, seq: this.sequence++ });
    if (message.type === 'event' && message.event === 'terminated') this.finish();
  }
  finish() { const { done } = this; this.done = () => {}; done(this.code); }
  answer(request, body) { this.send({ type: 'response', request_seq: request.seq, command: request.command, success: true, body: body ?? {} }); }
  launched(message) {
    const request = this.request;
    if (!request || message.command !== 'runInTerminal') return;
    this.request = undefined;
    if (message.success) { this.answer(request); return; }
    this.send({ type: 'response', request_seq: request.seq, command: 'launch', success: false, message: message.message });
    this.finish();
  }
  handleMessage(message) {
    if (this.disposed || message.type !== 'request') return;
    const { command } = message;
    if (command === 'initialize') { this.answer(message, { supportsConfigurationDoneRequest: true }); this.send({ type: 'event', event: 'initialized' }); return; }
    if (command === 'launch') {
      this.request = message;
      const { args, cwd, env } = this.program;
      this.console.launch({ seq: message.seq, arguments: { args, cwd, env } });
      return;
    }
    if (command === 'threads') { this.answer(message, { threads: [] }); return; }
    if (this.console.fromClient(message)) return;
    this.answer(message, command === 'setBreakpoints' ? { breakpoints: (message.arguments?.breakpoints ?? []).map(() => ({ verified: false })) } : undefined);
    if (command === 'disconnect') this.dispose();
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.console.dispose(); this.finish(); this.emitter.dispose();
  }
}

function createProcessRuns(vscode, { start } = {}) {
  // What has no configuration of its own is started again from what it was started with; `again` does it in place of that.
  const waiting = new Map(), sessions = new Set(), known = new Map(), MOST_KNOWN = 50;
  const subscriptions = [
    vscode.debug.registerDebugAdapterDescriptorFactory(PROCESS_TYPE, { createDebugAdapterDescriptor(session) {
      const token = session.configuration?.[TOKEN], run = waiting.get(token);
      if (!run || !vscode.workspace.isTrusted) throw Error('Start this program from its run configuration.');
      waiting.delete(token);
      const own = run.task && (options => new TaskProgram(run.task, options));
      return new vscode.DebugAdapterInlineImplementation(new ProcessSession(vscode, run.program, { done: run.ended, start: own ?? start }));
    } }),
    vscode.debug.onDidStartDebugSession?.(session => { if (session.type === PROCESS_TYPE) sessions.add(session); }),
    vscode.debug.onDidTerminateDebugSession?.(session => sessions.delete(session))
  ].filter(Boolean);
  const runs = {
    // `finished` tells the exit code, or nothing when the program was cut off.
    async run(options) {
      const { name, owner, folder, window, task, again, ...program } = options;
      if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before running its programs.');
      const token = randomUUID(); if (!owner) { known.set(token, again ?? (() => runs.run(options))); if (known.size > MOST_KNOWN) known.delete(known.keys().next().value); }
      let ended;
      const finished = new Promise(resolve => { ended = resolve; });
      if (task) Object.assign(program, { args: [name], options: { ...program.options, quiet: true } });
      waiting.set(token, { program, ended, task });
      const started = await vscode.debug.startDebugging(folder, { type: PROCESS_TYPE, request: 'launch', name, [TOKEN]: token, ...(owner && { [OWNER]: owner }),
        ...(window && { [WINDOW]: window }), noDebug: true, internalConsoleOptions: 'neverOpen' }, { noDebug: true, suppressSaveBeforeStart: true });
      if (!started) { waiting.delete(token); ended(undefined); throw Error(`${name} could not be started.`); }
      return { finished };
    },
    /** Starts the program of this session again. False when it isn't one of these. */
    async rerun(session) {
      const again = session?.type === PROCESS_TYPE && known.get(session.configuration?.[TOKEN]); if (!again) return false;
      if (sessions.has(session)) await vscode.debug.stopDebugging?.(session);
      await again(); return true;
    },
    dispose() { for (const item of subscriptions) item.dispose(); waiting.clear(); known.clear(); }
  };
  return runs;
}

module.exports = { OWNER, PROCESS_TYPE, ProcessSession, TaskProgram, WINDOW, createProcessRuns };
