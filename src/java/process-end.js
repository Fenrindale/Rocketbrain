'use strict';
const childProcess = require('node:child_process');
const path = require('node:path');

// What still runs when the window closes ends with it. Windows ends the programs of this process by itself, but not what those
// started: a build through mvnw.cmd or gradlew.bat, or a script of npm, went on without a window. So this process ends each of
// them with all it started, as the last thing it does. Nothing can be waited for then.

const WAIT = 4000;
const living = new Map();
let isHeard = false;

const started = () => [...living].filter(([child]) => child.pid);
const killer = all => [path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'),
  [...all.flatMap(([child]) => ['/PID', String(child.pid)]), '/T', '/F']];

function endAll({ platform = process.platform, run = childProcess.spawnSync, kill = process.kill } = {}) {
  const all = started();
  living.clear();
  if (!all.length) return;
  if (platform === 'win32') run(...killer(all), { windowsHide: true, stdio: 'ignore', timeout: WAIT });
  else for (const [child, isGroup] of all) try { kill(isGroup ? -child.pid : child.pid, 'SIGKILL'); } catch { /* It ended by itself. */ }
}

// For the start of the deactivation. Code OSS gives that five seconds and ends this process after six, and the last thing it does takes
// longer than one on a busy computer. What has not ended by then is still ended there.
function endSoon({ platform = process.platform, run = childProcess.spawn } = {}) {
  const all = started();
  if (platform === 'win32' && all.length) run(...killer(all), { windowsHide: true, stdio: 'ignore' }).once('error', () => {});
}

// `isGroup`: the program was started as the head of a process group. The answer lets the program go on without this process.
function endWithHost(child, { isGroup = false } = {}) {
  const release = () => { living.delete(child); };
  living.set(child, isGroup);
  child.once('exit', release); child.once('error', () => { if (!child.pid) release(); });
  if (!isHeard) { isHeard = true; process.once('exit', () => endAll()); }
  return release;
}

module.exports = { endAll, endSoon, endWithHost };
