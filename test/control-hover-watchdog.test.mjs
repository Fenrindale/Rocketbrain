import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../scripts/control-hover-watchdog.ps1');
const privateRoot = path.resolve(path.dirname(script), '../research/captures/paired');
test('external watchdog honors a short synthetic lease without sending input', {
  skip: process.platform !== 'win32'
}, t => {
  fs.mkdirSync(privateRoot, { recursive: true });
  const folder = fs.mkdtempSync(path.join(privateRoot, 'synthetic-watchdog-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const start = spawnSync('pwsh', ['-NoProfile', '-Command',
    '(Get-Process -Id ' + process.pid + ').StartTime.ToUniversalTime().ToString("o")'],
  { encoding: 'utf8' });
  assert.equal(start.status, 0, start.stderr);
  const token = randomBytes(16).toString('hex');
  const leasePath = path.join(folder, 'control-hover-lease.json');
  fs.writeFileSync(leasePath, JSON.stringify({
    schemaVersion: 1, token, ownerPid: process.pid, ownerStartUtc: start.stdout.trim(),
    expectedPid: 999999, expectedWindowHandle: 123456,
    expectedProcessPath: 'C:\\Synthetic\\idea64.exe', expectedProcessStartUtc: start.stdout.trim(),
    deadlineUtc: new Date(Date.now() + 3000).toISOString()
  }));
  const result = spawnSync('pwsh', ['-NoProfile', '-File', script,
    '-LeasePath', leasePath, '-Token', token, '-SelfTest'], { encoding: 'utf8', timeout: 8000 });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.existsSync(path.join(folder, 'control-hover-watchdog.ready')), true);
  const status = JSON.parse(fs.readFileSync(path.join(folder, 'control-hover-watchdog.json'), 'utf8'));
  assert.equal(status.simulated, true);
  assert.equal(status.fired, true);
  assert.equal(status.reason, 'deadline');
  assert.equal(status.recoverySent, 0);
});
test('external watchdog stops when the owner records Control release', {
  skip: process.platform !== 'win32'
}, t => {
  fs.mkdirSync(privateRoot, { recursive: true });
  const folder = fs.mkdtempSync(path.join(privateRoot, 'synthetic-watchdog-done-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const token = randomBytes(16).toString('hex');
  const leasePath = path.join(folder, 'control-hover-lease.json');
  fs.writeFileSync(leasePath, JSON.stringify({
    schemaVersion: 1, token, ownerPid: process.pid, ownerStartUtc: new Date().toISOString(),
    expectedPid: 999999, expectedWindowHandle: 123456,
    expectedProcessPath: 'C:\\Synthetic\\idea64.exe', expectedProcessStartUtc: new Date().toISOString(),
    deadlineUtc: new Date(Date.now() + 5000).toISOString()
  }));
  fs.writeFileSync(path.join(folder, 'control-hover.done'), '{}');
  const result = spawnSync('pwsh', ['-NoProfile', '-File', script,
    '-LeasePath', leasePath, '-Token', token, '-SelfTest'], { encoding: 'utf8', timeout: 8000 });
  assert.equal(result.status, 0, result.stderr);
  const status = JSON.parse(fs.readFileSync(path.join(folder, 'control-hover-watchdog.json'), 'utf8'));
  assert.equal(status.simulated, true);
  assert.equal(status.fired, false);
  assert.equal(status.reason, 'completed');
});
