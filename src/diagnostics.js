'use strict';

// Help > Diagnostic Tools, Collect Logs and Diagnostic Data: what only the extension process can read or write. The windows and the
// balloons stand in desktop/workbench/rocketbrainIdeWindows.ts; it names the folder the files go to.

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { zipArchive } = require('./zip-writer');

const MAX_FILE = 16 * 1024 * 1024, MAX_LOGS = 96 * 1024 * 1024, MAX_FILES = 2000, COMMAND_MS = 20000;
const two = value => String(value).padStart(2, '0');
const stamp = date => `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;

async function ownFolder(folder) {
  if (typeof folder !== 'string' || !path.isAbsolute(folder)) throw Error('Name an absolute folder for the file.');
  await fs.mkdir(folder, { recursive: true });
  return folder;
}

/** The last part of a log that is larger than a file in the archive may be. */
async function tail(file, size, limit) {
  const handle = await fs.open(file, 'r');
  try {
    const length = Math.min(size, limit), bytes = Buffer.alloc(length);
    const { bytesRead } = await handle.read(bytes, 0, length, size - length);
    return bytes.subarray(0, bytesRead);
  } finally { await handle.close(); }
}

/** Every file below the log folder, the newest first until the archive is full. What can't be read is named in the archive. */
async function readLogs(folder) {
  const found = [], skipped = [];
  const visit = async (place, name, depth) => {
    let entries;
    try { entries = await fs.readdir(place, { withFileTypes: true }); } catch (error) { skipped.push(`${name || '.'}: ${error.code || error.message}`); return; }
    for (const entry of entries) {
      const file = path.join(place, entry.name), at = name ? `${name}/${entry.name}` : entry.name;
      if (entry.isDirectory()) { if (depth < 8) await visit(file, at, depth + 1); }
      else if (entry.isFile() && found.length < MAX_FILES) {
        try { const { size, mtimeMs } = await fs.stat(file); found.push({ file, at, size, time: mtimeMs }); } catch { skipped.push(`${at}: gone`); }
      }
    }
  };
  await visit(folder, '', 0);
  const parts = {};
  let left = MAX_LOGS;
  for (const item of found.sort((a, b) => b.time - a.time || a.at.localeCompare(b.at))) {
    if (left <= 0) { skipped.push(`${item.at}: the archive is full`); continue; }
    try {
      const bytes = await tail(item.file, item.size, Math.min(MAX_FILE, left));
      if (bytes.length < item.size) skipped.push(`${item.at}: only its last ${bytes.length} of ${item.size} bytes`);
      parts[`logs/${item.at}`] = bytes; left -= bytes.length;
    } catch (error) { skipped.push(`${item.at}: ${error.code || error.message}`); }
  }
  return { parts, skipped };
}

function aboutText(vscode, about = {}, date = new Date()) {
  const extensions = (vscode.extensions?.all ?? []).filter(item => !item.packageJSON?.isBuiltin).map(item => `  ${item.id} ${item.packageJSON?.version ?? ''}`.trimEnd()).sort();
  const gib = bytes => `${(bytes / 1024 ** 3).toFixed(1)} GiB`;
  return [`Rocketbrain ${about.version ?? ''}`.trimEnd(), `Collected: ${date.toISOString()}`, `Code OSS: ${vscode.version ?? ''}`, `Node: ${process.versions.node}, Electron: ${process.versions.electron ?? '-'}`,
    `System: ${os.type()} ${os.release()} ${os.arch()}`, `Processors: ${os.cpus().length}`, `Memory: ${gib(os.totalmem())}, free ${gib(os.freemem())}`, `Mode: ${about.mode ?? ''}`.trimEnd(),
    'Extensions:', ...(extensions.length ? extensions : ['  none']), ''].join('\n');
}

/** What a Node process says about itself, without its environment and its command line. */
function ownThreads(report) {
  const stack = report?.javascriptStack, lines = ['"extension host" the process Rocketbrain runs in'];
  if (stack?.message) lines.push(`  ${stack.message}`);
  for (const line of stack?.stack ?? []) lines.push(`    ${line}`);
  const native = (report?.nativeStack ?? []).slice(0, 40);
  if (native.length) lines.push('  native:', ...native.map(frame => `    ${frame.symbol || frame.pc}`));
  for (const worker of report?.workers ?? []) lines.push('', `"worker ${worker.header?.threadId ?? ''}"`, ...(worker.javascriptStack?.stack ?? []).map(line => `    ${line}`));
  const handles = new Map();
  for (const handle of report?.libuv ?? []) if (handle.is_active) handles.set(handle.type, (handles.get(handle.type) ?? 0) + 1);
  if (handles.size) lines.push('', 'Open handles:', ...[...handles].sort().map(([type, count]) => `  ${type}: ${count}`));
  return lines.join('\n');
}

function createDiagnostics(vscode, { java, run = execFile, node = process, now = () => new Date(), inspector = () => require('node:inspector'), v8 = () => require('node:v8') } = {}) {
  let session;
  const post = (method, value) => new Promise((resolve, reject) => session.post(method, value, (error, answer) => error ? reject(Error(error.message || String(error))) : resolve(answer)));
  const end = () => { const old = session; session = undefined; try { old?.disconnect(); } catch { /* It is closed already. */ } };

  async function engineThreads() {
    const engine = java?.()?.engineProcess?.();
    if (!engine?.pid || !engine.javaHome) return 'The Java engine is not running.';
    const program = path.join(engine.javaHome, 'bin', node.platform === 'win32' ? 'jcmd.exe' : 'jcmd');
    const env = Object.fromEntries(Object.entries(node.env).filter(([name]) => !/^(?:CLASSPATH|JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|_JAVA_OPTIONS)$/iu.test(name)));
    return new Promise(resolve => run(program, ['-J-Dstdout.encoding=UTF-8', String(engine.pid), 'Thread.print', '-l'], { env, windowsHide: true, timeout: COMMAND_MS, maxBuffer: MAX_FILE, encoding: 'utf8' },
      (error, text) => resolve(error ? `The threads of the Java engine could not be read: ${error.message.split('\n')[0]}` : text.replace(/\r\n/gu, '\n').trimEnd())));
  }

  return {
    profiling: () => !!session,
    async startProfile() {
      if (session) return { running: true };
      const { Session } = inspector();
      session = new Session();
      try {
        session.connect();
        await post('Profiler.enable'); await post('Profiler.setSamplingInterval', { interval: 1000 }); await post('Profiler.start');
      } catch (error) { end(); throw error; }
      return { running: true };
    },
    async stopProfile({ folder } = {}) {
      if (!session) return undefined;
      try {
        const { profile } = await post('Profiler.stop');
        const file = path.join(await ownFolder(folder), `rocketbrain-cpu-${stamp(now())}.cpuprofile`);
        await fs.writeFile(file, JSON.stringify(profile));
        return { file };
      } finally { end(); }
    },
    async memorySnapshot({ folder } = {}) {
      const file = path.join(await ownFolder(folder), `rocketbrain-memory-${stamp(now())}.heapsnapshot`);
      return { file: v8().writeHeapSnapshot(file) || file };
    },
    async dumpThreads({ folder } = {}) {
      const date = now(), file = path.join(await ownFolder(folder), `threadDump-${stamp(date)}.txt`);
      let own;
      try { own = ownThreads(node.report?.getReport()); } catch (error) { own = `The threads of Rocketbrain could not be read: ${error.message}`; }
      await fs.writeFile(file, [`Thread dump, ${date.toISOString()}`, '', own, '', '--- Java engine ---', '', await engineThreads(), ''].join('\n'));
      return { file };
    },
    async collectLogs({ logs, folder, about } = {}) {
      if (typeof logs !== 'string' || !path.isAbsolute(logs)) throw Error('Name the log folder.');
      const date = now(), { parts, skipped } = await readLogs(logs);
      const file = path.join(await ownFolder(folder), `rocketbrain-logs-${stamp(date)}.zip`);
      await fs.writeFile(file, zipArchive({ 'about.txt': aboutText(vscode, about, date), ...(skipped.length ? { 'left-out.txt': skipped.join('\n') + '\n' } : {}), ...parts }));
      return { file, files: Object.keys(parts).length };
    },
    dispose: end,
  };
}

function registerDiagnostics(vscode, options) {
  const tools = createDiagnostics(vscode, options);
  const commands = { profiling: () => tools.profiling(), startProfile: () => tools.startProfile(), stopProfile: request => tools.stopProfile(request), memorySnapshot: request => tools.memorySnapshot(request),
    dumpThreads: request => tools.dumpThreads(request), collectLogs: request => tools.collectLogs(request) };
  return vscode.Disposable.from(...Object.entries(commands).map(([name, action]) => vscode.commands.registerCommand(`rocketbrain.diagnostics.${name}`, action)), { dispose: () => tools.dispose() });
}

module.exports = { createDiagnostics, registerDiagnostics, readLogs, ownThreads, stamp };
