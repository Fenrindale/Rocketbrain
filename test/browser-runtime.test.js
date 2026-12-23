'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { spawnSync } = require('node:child_process');

test('a browser that never ends keeps neither its test nor the process waiting', () => {
  // The "browser" is a Node.js process that runs on, and its close never answers.
  const script = `const { spawn } = require('node:child_process'), { endingBrowsers } = require(${JSON.stringify(path.join(__dirname, 'helpers', 'browser-runtime.js'))});
    const children = [], chromium = { name: () => 'chromium', launch: async () => { const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'pipe' }); child.kill = () => true; children.push(child); return { close: () => new Promise(() => {}) }; } };
    (async () => { const made = endingBrowsers(chromium, process.execPath, 50), [first] = await Promise.all([made.launch(), made.launch()]); await first.close();
      console.log(made.name(), children.map(child => child.stdin.destroyed).join()); process.once('exit', () => { for (const child of children) process.kill(child.pid); }); children[1].unref(); for (const pipe of children[1].stdio) pipe?.destroy(); })();`;
  const result = spawnSync(process.execPath, ['-e', script], { encoding: 'utf8', timeout: 20_000, windowsHide: true });
  assert.equal(result.error, undefined); assert.equal(result.stderr, ''); assert.equal(result.stdout.trim(), 'chromium true,false'); assert.equal(result.status, 0);
});
