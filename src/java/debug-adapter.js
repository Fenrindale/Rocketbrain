'use strict';
const net = require('node:net');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { TemporarySourceBreakpoints } = require('./debug-temporary-breakpoints');
const { ProgramConsole } = require('./debug-console');
const { BlockStep, STEP_OUT_OF_BLOCK, tellTypes } = require('./debug-views');
const { StepInto } = require('./debug-step-into');

function sameSource(raw, file) {
  if (typeof raw!=='string') return false;
  try {
    const selected=raw.startsWith('file:') ? fileURLToPath(raw) : raw;
    return path.isAbsolute(selected) && !path.relative(selected,file);
  } catch {return false;}
}

// The requests that let a program go on.
const GOES_ON = /^(?:continue|next|stepIn|stepOut|rocketbrain\/force\w+)$/u;

// Own DAP transport: the public Java engine still owns Java/JDI semantics.
class JavaDebugAdapter {
  constructor(vscode, port, observe = () => {}, output, observeRequest = () => {}, sourceLines, verifiedFieldPort, sourceLinePort, onTemporaryChange = () => {}, consoleEncoding, consoleOptions, exceptionActions, views = () => ({}), stepping = () => ({}), kills) {
    this.emitter = new vscode.EventEmitter(); this.onDidSendMessage = this.emitter.event;
    this.buffer = Buffer.alloc(0); this.stops = 0; this.mutations = new Set(); this.disposed = false; this.observe = observe; this.output = output;
    this.observeRequest = observeRequest;
    this.sourceLines=sourceLines;
    this.sourceLinePort=sourceLinePort;
    this.verifiedFieldPort=verifiedFieldPort;
    this.exceptionActions=exceptionActions;
    this.views=views;
    this.block = new BlockStep({ write: message => this.put(message), send: message => this.send(message), deliver: message => { this.deliver(message); this.flush(); }, stops: () => this.stops });
    this.into = new StepInto({ write: message => this.put(message), deliver: message => { this.deliver(message); this.flush(); }, stops: () => this.stops, wants: stepping });
    this.vscode=vscode;
    this.temporaryBreakpoints = new TemporarySourceBreakpoints({
      write: message => this.write(message), publish: message => this.send(message), onChange: onTemporaryChange
    });
    if (consoleEncoding) this.program = new ProgramConsole({ encoding: consoleEncoding, options: consoleOptions, kills, send: message => this.send(message),
      write: message => this.write(message), done: () => this.dispose() });
    this.socket = net.connect({ host: '127.0.0.1', port });
    this.socket.on('data', chunk => this.read(chunk));
    this.socket.on('error', error => this.fail(error));
    this.socket.on('close', () => { if (!this.disposed && !this.program?.engineClosed()) { if (this.terminated) this.dispose(); else this.fail(new Error('Java debugger connection closed.')); } });
  }
  send(message) { this.flush(); this.fire(message); }
  fire(message) { if (this.disposed) return; this.observe(message); this.emitter.fire(message); }
  // A breakpoint that logs and does not stop gives a line for each round of a loop: the lines that came together go on together.
  show(message) {
    const body = message.type === 'event' && message.event === 'output' ? message.body : undefined;
    // The engine fills in what a line does not have: no value, the source line 0.
    if (body?.category !== 'console' || typeof body.output !== 'string' || body.source || body.line || body.variablesReference || body.group || body.data) return this.send(message);
    if (this.lines) this.lines.body.output += body.output; else this.lines = { ...message, body: { ...body } };
  }
  flush() { const { lines } = this; this.lines = undefined; if (lines) this.fire(lines); }
  fail(error) {
    if (this.disposed) return;
    this.output?.appendLine(`Java debug transport: ${error.message}`);
    this.send({ type: 'event', seq: 0, event: 'output', body: { category: 'stderr', output: `Rocketbrain Java: ${error.message}\n` } });
    this.send({ type: 'event', seq: 0, event: 'terminated', body: {} }); this.dispose();
  }
  read(chunk) {
    if (this.disposed) return;
    this.buffer = Buffer.concat([this.buffer, chunk]);
    this.messages();
    this.flush();
  }
  messages() {
    while (true) {
      const end = this.buffer.indexOf('\r\n\r\n');
      if (end < 0) { if (this.buffer.length > 8192) this.fail(new Error('Invalid DAP header.')); return; }
      const match = /(?:^|\r\n)Content-Length:\s*(\d+)(?:\r\n|$)/i.exec(this.buffer.subarray(0, end).toString('ascii'));
      const count = match ? Number(match[1]) : NaN;
      if (!Number.isSafeInteger(count) || count < 0 || count > 32 * 1024 * 1024) return this.fail(new Error('Invalid DAP payload length.'));
      if (this.buffer.length < end + 4 + count) return;
      let message;
      try { message = JSON.parse(this.buffer.subarray(end + 4, end + 4 + count).toString('utf8')); }
      catch { return this.fail(new Error('Invalid DAP JSON.')); }
      this.buffer = this.buffer.subarray(end + 4 + count);
      if (message.type === 'response' && message.command === 'initialize' && message.success) message = { ...message, body: { ...message.body, supportsSetExpression: true } };
      message = tellTypes(message, this.views().qualified === true);
      if (message.type === 'response' && this.mutations.delete(message.request_seq)) {
        message = { ...message, command: 'setExpression', body: message.success ? { value: message.body?.result, type: message.body?.type, presentationHint: message.body?.presentationHint, variablesReference: message.body?.variablesReference || 0, namedVariables: message.body?.namedVariables, indexedVariables: message.body?.indexedVariables } : message.body };
      }
      if (message.type === 'event' && message.event === 'terminated') this.terminated = true;
      if (message.type === 'event' && message.event === 'stopped') this.stops++;
      if (!this.block.take(message) && !this.into.take(message)) this.deliver(message);
    }
  }
  deliver(message) {
    const visible = this.temporaryBreakpoints.transform(message);
    const shown = visible && this.program ? this.program.fromEngine(visible) : visible;
    if (shown) { this.show(shown); this.program?.afterEngine(shown); }
  }
  handleMessage(message) {
    if (this.disposed || this.program?.fromClient(message)) return;
    if (message.type === 'request' && message.command === STEP_OUT_OF_BLOCK) return this.block.start(message);
    if (message.type === 'request' && message.command === 'pause') { this.block.pause(); this.into.pause(); }
    let outgoing = message;
    if (message.type==='request' && message.command==='attach') {
      const args={...message.arguments};
      const verifiedPort=this.verifiedFieldPort;
      this.verifiedFieldPort=undefined;
      delete args.rocketbrainLocalKotlinFieldValues;
      delete args.rocketbrainKotlinSourceLines;
      delete args.rocketbrainGroovySourceLines;
      if (Number.isInteger(verifiedPort) && args.port===verifiedPort && args.hostName==='127.0.0.1') {
        args.rocketbrainLocalKotlinFieldValues=true;
      }
      if (this.sourceLines && Number.isInteger(this.sourceLinePort) &&
          args.hostName==='127.0.0.1' && args.port===this.sourceLinePort) {
        const key=this.sourceLines.format==='RocketbrainGroovySourceLines1'
          ? 'rocketbrainGroovySourceLines' : 'rocketbrainKotlinSourceLines';
        args[key]=this.sourceLines;
      } else {
        this.sourceLines=undefined;
      }
      this.sourceLinePort=undefined;
      outgoing={...message,arguments:args};
    } else if (this.sourceLines && message.type==='request' &&
        message.command==='setBreakpoints' && this.vscode.workspace.textDocuments.some(document=>
        document.isDirty && document.uri.scheme==='file' && !document.uri.authority &&
        sameSource(message.arguments?.source?.path,document.uri.fsPath))) {
      outgoing={...message,arguments:{...message.arguments,sourceModified:true}};
    }
    if (message.type === 'request' && message.command === 'setExceptionBreakpoints' && this.exceptionActions) {
      outgoing = { ...message, arguments: { ...message.arguments, rocketbrainActions: this.exceptionActions() } };
    }
    // Another thread can stop the program while this request is on its way: the engine then knows that nobody has seen it yet.
    if (message.type === 'request' && GOES_ON.test(message.command)) {
      this.into.request(message);
      outgoing = { ...message, arguments: { ...message.arguments, rocketbrainStops: this.stops } };
    }
    if (message.type === 'request' && message.command === 'setExpression') {
      const args = message.arguments || {};
      if (typeof args.expression !== 'string' || !args.expression.trim() || typeof args.value !== 'string' || !Number.isInteger(args.frameId)) {
        this.send({ type: 'response', seq: 0, request_seq: message.seq, command: 'setExpression', success: false, message: 'Java expression mutation requires an expression, value and stopped frameId.' }); return;
      }
      // Only a user-initiated DAP setExpression request reaches this assignment.
      // Java evaluation validates assignability and the target type in that frame.
      this.mutations.add(message.seq);
      outgoing = { ...message, command: 'evaluate', arguments: { expression: `${args.expression} = (${args.value})`, frameId: args.frameId, context: 'repl', format: args.format } };
    }
    if (!this.temporaryBreakpoints.request(outgoing)) this.write(outgoing);
  }
  write(message) {
    this.observeRequest(message);
    this.put(message);
  }
  put(message) {
    const body = Buffer.from(JSON.stringify(message));
    this.socket.write(Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`), body]));
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.program?.dispose();
    this.mutations.clear();
    this.block.dispose();
    this.into.dispose();
    this.temporaryBreakpoints.dispose();
    this.socket.destroy();
    this.emitter.dispose();
  }
}
module.exports = { JavaDebugAdapter };
