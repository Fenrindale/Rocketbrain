'use strict';
const childProcess = require('node:child_process');
const { consoleBytes, consoleDecoder } = require('./console-encoding');
const { endWithHost } = require('./process-end');
const { isWindowed } = require('./program-window');

// The program of a run or debug session, started here instead of in a terminal: the console of the Run and Debug tool windows
// shows what it writes, gives it what is typed and says how it ended.

// Marks parts of the console text for the tool window. Nothing else reads them, and `plainConsoleText` takes them out.
const MARK = '\u001b]7749;', MARK_END = '\u0007';
const marked = (kind, text) => `${MARK}${kind}${MARK_END}${text}${MARK}${MARK_END}`;
const plainConsoleText = text => String(text ?? '').replace(/\u001b\]7749;[a-z]*\u0007/gu, '');

const quote = value => !value || /[\s"]/u.test(value) ? `"${value.replaceAll('"', '\\"')}"` : value;
const commandText = args => args.map(quote).join(' ');

// The address the debugger listens on, as the program was given it.
function debugAddress(args) {
  const agent = args.find(value => /^-agentlib:jdwp=/u.test(value));
  const address = agent && /(?:^|[=,])address=([^,]+)/u.exec(agent)?.[1];
  return address ? (/:/u.test(address) ? address : `127.0.0.1:${address}`).replace(/^localhost:/u, '127.0.0.1:') : undefined;
}

function programEnvironment(changes, base = process.env) {
  const env = {};
  for (const [name, value] of Object.entries(base)) {
    if (!/^(?:ELECTRON_|VSCODE_|CHROME_)/iu.test(name) && value !== undefined) env[name] = value;
  }
  for (const [name, value] of Object.entries(changes || {})) {
    for (const known of Object.keys(env)) if (process.platform === 'win32' && known.toLowerCase() === name.toLowerCase() && known !== name) delete env[known];
    if (value === null || value === undefined) delete env[name]; else env[name] = String(value);
  }
  return env;
}

// Ctrl+C for a program without a window of its own, so that its shutdown hooks run.
function interrupt(pid, { platform = process.platform, spawn = childProcess.spawn, kill = process.kill } = {}) {
  if (!Number.isSafeInteger(pid) || pid < 1) return Promise.resolve(false);
  if (platform !== 'win32') {
    try { kill(pid, 'SIGINT'); return Promise.resolve(true); } catch { return Promise.resolve(false); }
  }
  const members = [['kernel32', 'bool AttachConsole(uint process)'], ['kernel32', 'bool FreeConsole()'], ['kernel32', 'bool SetConsoleCtrlHandler(IntPtr handler, bool add)'],
    ['kernel32', 'bool GenerateConsoleCtrlEvent(uint control, uint group)'], ['ntdll', 'IntPtr RtlGetCurrentPeb()']]
    .map(([library, member]) => `[DllImport("${library}.dll")] public static extern ${member};`).join(' ');
  // A program whose parents ignore Ctrl+C ignores it too. The helper has the same parents, so it reads its own flag first.
  const script = `$ProgressPreference = 'SilentlyContinue'; $k = Add-Type -PassThru -Namespace Rocketbrain -Name Console -MemberDefinition '${members}'; ` +
    '$m = [Runtime.InteropServices.Marshal]; if ([IntPtr]::Size -eq 8 -and ($m::ReadInt32($m::ReadIntPtr($k::RtlGetCurrentPeb(), 0x20), 0x18) -band 1)) { exit 2 }; [void]$k::FreeConsole(); ' +
    `if (-not $k::AttachConsole(${pid})) { exit 1 }; [void]$k::SetConsoleCtrlHandler([IntPtr]::Zero, $true); ` +
    'if ($k::GenerateConsoleCtrlEvent(0, 0)) { exit 0 } else { exit 1 }';
  return new Promise(resolve => {
    const helper = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
      { windowsHide: true, stdio: 'ignore' });
    helper.once('error', () => resolve(false));
    helper.once('exit', code => resolve(code === 0));
  });
}

class ProgramProcess {
  // `inherit`: the program gets the environment of this one too. `whole`: the last argument is a command line for cmd.exe.
  constructor({ args, cwd, env, encoding, inherit = true, whole = false }, { output, closed, spawn = childProcess.spawn, soft = interrupt, platform = process.platform }) {
    this.args = args;
    this.address = debugAddress(args);
    this.soft = soft;
    this.platform = platform;
    this.spawn = spawn;
    // cmd.exe would ask whether to end the batch file.
    this.whole = whole;
    this.finished = false;
    this.encoding = encoding;
    this.child = spawn(args[0], args.slice(1), { cwd: cwd || undefined, env: programEnvironment(env, inherit ? process.env : {}), windowsHide: !isWindowed(args[0], { platform }),
      stdio: ['pipe', 'pipe', 'pipe'], ...(whole && { windowsVerbatimArguments: true }) });
    this.leave = endWithHost(this.child);
    for (const [category, stream] of [['stdout', this.child.stdout], ['stderr', this.child.stderr]]) {
      const read = consoleDecoder(encoding);
      stream.on('data', chunk => { const text = read.decode(chunk, { stream: true }); if (text) output(category, text); });
      stream.on('end', () => { const text = read.decode(); if (text) output(category, text); });
    }
    this.child.stdin.on('error', () => {});
    this.child.once('error', error => { if (this.finished) return; this.finished = true; closed(null, error); });
    this.child.once('close', (code, signal) => { if (this.finished) return; this.finished = true; closed(code ?? (signal ? 1 : 0)); });
  }
  get pid() { return this.child.pid; }
  started() {
    return new Promise((resolve, reject) => {
      if (this.child.pid) return resolve(this.child.pid);
      this.child.once('spawn', () => resolve(this.child.pid));
      this.child.once('error', reject);
    });
  }
  input(text) {
    if (this.finished || this.child.stdin.destroyed || this.child.stdin.writableEnded) return false;
    this.child.stdin.write(consoleBytes(this.encoding, text));
    return true;
  }
  endInput() { if (!this.finished) this.child.stdin.end(); }
  // Standard input comes from a file.
  feed(stream) { stream.once('error', () => this.endInput()); stream.pipe(this.child.stdin); }
  // The first time the program may finish its work; after that it is ended.
  async stop() {
    if (this.finished) return;
    if (this.stopping) return this.kill();
    this.stopping = true;
    if (this.whole || !await this.soft(this.pid) && !this.finished) this.kill();
  }
  kill() {
    if (this.finished) return;
    if (this.platform === 'win32' && this.pid) {
      this.spawn('taskkill.exe', ['/PID', String(this.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).once('error', () => this.child.kill());
    } else this.child.kill('SIGKILL');
  }
}

module.exports = { ProgramProcess, commandText, debugAddress, interrupt, marked, plainConsoleText, programEnvironment };
