'use strict';

const { spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');

// The worker as a file of its own: next to the bundled extension, or next to this module in the sources.
const workerFile = () => path.join(__dirname, path.basename(__dirname) === 'http' ? 'script-worker.js' : 'http-script-worker.js');

// The process for the scripts of one run; it starts with the first script. It may read `folders` and can neither write files nor
// start other programs.
function createScripts({ folders = [], executable = process.execPath, worker = workerFile(), env = process.env } = {}) {
  let child, lines, count = 0; const waiting = new Map();
  const end = message => { const open = [...waiting.values()]; waiting.clear(); child = undefined; for (const { reject } of open) reject(Error(message)); };
  const start = () => {
    const inside = folder => `--allow-fs-read=${folder.replace(/[\\/]+$/u, '')}${path.sep}*`, problems = [];
    const started = child = spawn(executable, ['--no-warnings', '--permission', path.basename(path.dirname(worker)) === 'http' ? inside(path.dirname(worker)) : `--allow-fs-read=${worker}`, ...folders.map(inside), '--experimental-vm-modules', worker],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...env, ELECTRON_RUN_AS_NODE: '1', NODE_OPTIONS: '' } });
    started.stdin.on('error', () => {}); started.stderr.on('data', chunk => { problems.push(String(chunk)); if (problems.length > 20) problems.shift(); });
    started.on('error', error => { if (child === started) end(`Scripts cannot run: ${error.message}`); });
    started.on('exit', () => { if (child === started) end(problems.join('').trim().split('\n').slice(0, 3).join(' ') || 'The script was stopped'); });
    lines = readline.createInterface({ input: started.stdout });
    lines.on('line', line => {
      let message; try { message = JSON.parse(line); } catch { return; }
      const task = waiting.get(message.id); if (!task) return;
      if (message.done) { waiting.delete(message.id); task.resolve(message.done); } else if (message.test) task.onTest?.(message.test); else task.onLog?.(message.log, message.level);
    });
  };
  const dispose = () => { const old = child; end('The request was stopped'); lines?.close(); old?.kill(); };
  return {
    run(task, { onLog, onTest, signal } = {}) {
      return new Promise((resolve, reject) => {
        if (signal?.aborted) { reject(Error('The request was stopped')); return; }
        if (!child) start();
        const id = ++count, finish = done => value => { signal?.removeEventListener('abort', dispose); done(value); };
        signal?.addEventListener('abort', dispose, { once: true });
        waiting.set(id, { resolve: finish(resolve), reject: finish(reject), onLog, onTest }); child.stdin.write(`${JSON.stringify({ ...task, id })}\n`);
      });
    },
    dispose,
  };
}

module.exports = { createScripts };
