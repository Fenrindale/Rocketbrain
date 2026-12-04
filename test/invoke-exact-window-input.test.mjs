import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../scripts/invoke-exact-window-input.ps1');
const windows = process.platform === 'win32';
function request() {
  return { schemaVersion: 1, product: 'idea',
    expectedProcessPath: 'C:\\Synthetic\\idea64.exe', expectedPid: 999999,
    expectedWindowHandle: 123456, expectedWindowTitle: 'IntelliJ IDEA Home',
    expectedWindowClass: 'SunAwtFrame', notBeforeUtc: new Date().toISOString(),
    expectedWindowRect: { x: 100, y: 100, width: 400, height: 400 },
    action: { kind: 'click', intent: 'synthetic Ctrl+click', screenX: 200, screenY: 240,
      modifiers: ['Control'], requireHover: true } };
}
function run(input, mode) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-exact-input-'));
  try {
    const file = path.join(folder, 'request.json');
    fs.writeFileSync(file, JSON.stringify(input));
    return spawnSync('pwsh', ['-NoProfile', '-File', script, '-RequestPath', file, ...(mode ? [mode] : [])],
      { encoding: 'utf8' });
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
}
test('exact target request validates and Win32 interop compiles without input', { skip: !windows }, () => {
  const input = request();
  const valid = run(input, '-ValidateOnly');
  assert.equal(valid.status, 0, valid.stderr);
  assert.equal(JSON.parse(valid.stdout).inputEventsSent, 0);
  const compile = run(input, '-CompileOnly');
  assert.equal(compile.status, 0, compile.stderr);
  assert.deepEqual(JSON.parse(compile.stdout), { compiled: true, product: 'idea', inputEventsSent: 0 });
});
test('stale target and outside click are rejected before any input', { skip: !windows }, () => {
  const stale = request();
  stale.notBeforeUtc = new Date(Date.now() - 11 * 60_000).toISOString();
  assert.notEqual(run(stale, '-ValidateOnly').status, 0);
  const outside = request();
  outside.action.screenX = 700;
  assert.notEqual(run(outside, '-ValidateOnly').status, 0);
});
test('input path cannot run without the explicit switch and exact executable', { skip: !windows }, () => {
  const input = request();
  const withoutSwitch = run(input, '');
  assert.notEqual(withoutSwitch.status, 0);
  assert.match(withoutSwitch.stderr, /AllowInput/);
  const missingExecutable = run(input, '-AllowInput');
  assert.notEqual(missingExecutable.status, 0);
  assert.match(missingExecutable.stderr, /executable is missing/);
});
