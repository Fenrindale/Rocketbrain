'use strict';
const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { ProgramProcess, commandText, marked, plainConsoleText } = require('./debug-process');

// Stands between the editor and the Java debug engine while a program has its console in the Run or Debug tool window.
// The engine asks for a terminal, and the program is started here instead; its end is told after the last of its text.

const REQUEST = 'rocketbrain/console';
const CONSOLE_MARKER = '__rocketbrainConsole';
const END_WAIT = 2000, DISCONNECT_WAIT = 1300, DUMP_LIMIT = 8 * 1024 * 1024;

// The thread dump of a running program, from the tools beside its own java.exe.
function threadDump(java, pid, { run = childProcess.execFile, exists = fs.existsSync } = {}) {
  const folder = path.dirname(java), suffix = /\.exe$/iu.test(java) ? '.exe' : '';
  const tool = [['jcmd', [String(pid), 'Thread.print', '-l']], ['jstack', ['-l', String(pid)]]]
    .map(([name, args]) => [path.join(folder, name + suffix), args]).find(([file]) => exists(file));
  if (!tool) return Promise.reject(Error('The JDK of the program has no jcmd or jstack.'));
  return new Promise((resolve, reject) => run(tool[0], tool[1], { windowsHide: true, maxBuffer: DUMP_LIMIT, timeout: 20000 },
    (error, stdout) => error && !stdout ? reject(error) : resolve(String(stdout))));
}

// What the configuration asks of the console: `input` and `saveTo` are files, `inherit` false leaves out the environment of this
// program, and `jar` is started with -jar.
const LAUNCH_OPTIONS = 'rocketbrainConsole';
function jarCommand(args, jar) {
  const at = args.findIndex((value, index) => ['-cp', '-classpath'].includes(value) && args[index + 1] === jar);
  return at < 0 ? args : [...args.slice(0, at), '-jar', jar, ...args.slice(at + 3)];
}

class ProgramConsole {
  // `send` goes to the editor and `write` to the engine; `done` runs when the editor was told of the end and lets go.
  constructor({ send, write, done, encoding, options = {}, kills = () => false, start = options => new ProgramProcess(options.launch, options), dump = threadDump,
    setTimer = setTimeout, clearTimer = clearTimeout }) {
    Object.assign(this, { send, write, done, encoding, options, kills, start, dump, setTimer, clearTimer });
    this.sequence = 0x70000000;
    this.own = new Set();
  }
  get running() { return Boolean(this.program) && !this.program.finished; }
  say(category, output) { this.log?.write(plainConsoleText(output)); if (!this.left) this.send({ type: 'event', seq: 0, event: 'output', body: { category, output } }); }
  answer(request, body, error) {
    this.send({ type: 'response', seq: 0, request_seq: request.seq, command: request.command, success: !error,
      ...(error ? { message: error } : { body: body ?? {} }) });
  }
  engineRequest(command, args) {
    const seq = this.sequence++;
    this.own.add(seq);
    this.write({ type: 'request', seq, command, arguments: args });
  }

  // Gives back what the editor may see now.
  fromEngine(message) {
    if (message.type === 'request' && message.command === 'runInTerminal') { this.launch(message); return undefined; }
    if (message.type === 'response' && this.own.delete(message.request_seq)) return undefined;
    // The engine knows no exit code of a program it did not start.
    if (message.type === 'event' && message.event === 'exited' && this.program) return undefined;
    if (message.type === 'event' && message.event === 'terminated' && this.program) {
      if (this.running) { this.ended = message; this.hurry(); return undefined; }
      if (this.told) return undefined;
      this.told = true;
    }
    return message;
  }
  // After the launch was answered, so that this line stands before the program's own text.
  afterEngine(message) {
    if (message.type === 'response' && message.command === 'launch' && message.success && this.program?.address && !this.connected) {
      this.connected = true;
      this.say('console', `Connected to the target VM, address: '${this.program.address}', transport: 'socket'\n`);
    }
  }
  launch(message) {
    const { cwd, env } = message.arguments ?? {}, { options } = this;
    const args = options.jar && Array.isArray(message.arguments?.args) ? jarCommand(message.arguments.args, options.jar) : message.arguments?.args;
    const reply = (success, details) => this.write({ type: 'response', seq: 0, request_seq: message.seq, command: 'runInTerminal', success, ...details });
    if (!Array.isArray(args) || !args.length || this.program) return reply(false, { message: 'The program could not be started.' });
    if (options.saveTo) this.save(options.saveTo);
    // A task of Rocketbrain itself, such as SQL run on a data source, writes its own lines and has no command line.
    if (!options.quiet) this.say('console', marked('command', options.whole ? args.at(-1).replace(/^"|"$/gu, '') : commandText(args)) + '\n');
    try {
      this.program = this.start({ launch: { args, cwd, env, encoding: this.encoding, inherit: options.inherit !== false, whole: options.whole === true },
        output: (category, text) => this.say(category, text), closed: (code, error) => this.closed(code, error) });
    } catch (error) { return reply(false, { message: error.message }); }
    this.program.started().then(pid => {
      if (options.input) this.program.feed(fs.createReadStream(options.input));
      this.send({ type: 'event', seq: 0, event: 'process', body: { name: args[0], systemProcessId: pid, isLocalProcess: true, startMethod: 'launch' } });
      reply(true, { body: { processId: pid } });
    }, error => reply(false, { message: error.message }));
  }
  save(file) {
    const failed = error => { this.log = undefined; this.say('stderr', `${error.message}\n`); };
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); this.log = fs.createWriteStream(file).once('error', failed); } catch (error) { failed(error); }
  }
  closed(code, error) {
    this.clearTimer(this.timer);
    if (this.left) return;
    if (error && code === null) this.say('stderr', `${error.message}\n`);
    else {
      if (this.connected) this.say('console', `Disconnected from the target VM, address: '${this.program.address}', transport: 'socket'\n`);
      if (!this.options.quiet) this.say('console', `\nProcess finished with exit code ${code}\n`);
      this.send({ type: 'event', seq: 0, event: 'exited', body: { exitCode: code } });
    }
    const ended = this.ended ?? { type: 'event', seq: 0, event: 'terminated', body: {} };
    // The engine tells the end of a run on its own; it is waited for a moment so that the end is told once.
    if (this.ended || this.detached) this.tell(ended); else this.timer = this.setTimer(() => this.tell(ended), END_WAIT);
    this.disconnecting?.();
  }
  tell(message) {
    if (this.told) return;
    this.told = true;
    this.clearTimer(this.timer);
    this.log?.end(); this.log = undefined;
    this.send(message);
  }
  // The engine lost the program, which still writes or closes.
  hurry() {
    if (this.detached) return;
    this.clearTimer(this.timer);
    this.timer = this.setTimer(() => { if (this.running) this.program.kill(); }, END_WAIT);
  }
  // Ctrl+C reaches only a program that runs, so a paused one is let go first.
  async stop() {
    if (!this.running) return;
    // Kill the debug process immediately: no shutdown hook of the program runs.
    if (this.program.address && this.kills()) { this.program.kill(); return; }
    if (this.program.address && !this.detached) {
      this.detached = true;
      this.engineRequest('disconnect', { terminateDebuggee: false, restart: false });
    }
    await this.program.stop();
  }

  // True when the request ends here.
  fromClient(message) {
    if (message.type !== 'request') return false;
    if (message.command === REQUEST) { void this.request(message); return true; }
    // The program goes on by itself, and nothing of it is told any more.
    if (message.command === 'disconnect' && this.running && message.arguments?.terminateDebuggee === false) { this.detached = this.left = true; this.program.leave?.(); return false; }
    if (message.command === 'disconnect' && this.program && message.arguments?.terminateDebuggee !== false) {
      if (!this.running) {
        if (!this.engineGone && !this.detached) return false;
        this.answer(message); this.done();
        return true;
      }
      // The editor waits two seconds for this answer, and what the program says at its end comes before it.
      const limit = this.setTimer(() => this.program.kill(), DISCONNECT_WAIT);
      this.disconnecting = () => {
        this.clearTimer(limit);
        if (this.detached || this.engineGone) { this.answer(message); this.done(); } else this.write(message);
      };
      void this.stop();
      return true;
    }
    return false;
  }
  async request(message) {
    const { action, text } = message.arguments ?? {};
    try {
      if (action === 'state') return this.answer(message, { running: this.running, pid: this.program?.pid, stopping: Boolean(this.program?.stopping) });
      if (!this.running) throw Error('The program has ended.');
      if (action === 'input' && typeof text === 'string') {
        if (!this.program.input(text)) throw Error('The program takes no input.');
        this.say('stdout', marked('input', text));
      } else if (action === 'end') this.program.endInput();
      else if (action === 'stop') void this.stop();
      else if (action === 'exit') this.program.kill();
      else if (action === 'dump') return this.answer(message, { text: await this.dump(this.program.args[0], this.program.pid) });
      else throw Error('Unknown request of the console.');
      return this.answer(message);
    } catch (error) { return this.answer(message, undefined, error.message); }
  }
  // The engine's connection closed. True while the program still needs this side.
  engineClosed() { this.engineGone = true; return this.running && !this.left; }
  dispose() { this.clearTimer(this.timer); if (this.running && !this.left) this.program.kill(); }
}

module.exports = { CONSOLE_MARKER, LAUNCH_OPTIONS, ProgramConsole, REQUEST, threadDump };
