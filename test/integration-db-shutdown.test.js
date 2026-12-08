'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { test } = require('node:test');
const { isChildRunning: isMariaDbChildRunning } = require('../scripts/integration-db');
const { isChildRunning: isMysqlChildRunning } = require('../scripts/integration-mysql');
const childGuards = [isMariaDbChildRunning, isMysqlChildRunning];

test('a signal-terminated owned child is no longer treated as a running MySQL or MariaDB fixture', { timeout: 10000 }, async () => {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
    windowsHide: true,
    stdio: 'ignore'
  });
  const exit = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });
  try {
    for (const isChildRunning of childGuards) assert.equal(isChildRunning(child), true);
    assert.equal(child.kill(), true);
    const result = await exit;
    assert.equal(result.code, null);
    assert.ok(result.signal);
    assert.equal(child.exitCode, null);
    assert.equal(child.signalCode, result.signal);
    for (const isChildRunning of childGuards) assert.equal(isChildRunning(child), false);
  } finally {
    if (isMysqlChildRunning(child)) child.kill();
  }
});
