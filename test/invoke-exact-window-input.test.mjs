import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../scripts/invoke-exact-window-input.ps1');
const privateRoot = path.resolve(path.dirname(script), '../research/captures/paired');
const windows = process.platform === 'win32';
function request() {
  return { schemaVersion: 1, product: 'idea',
    expectedProcessPath: 'C:\\Synthetic\\idea64.exe', expectedPid: 999999,
    expectedWindowHandle: 123456, expectedWindowTitle: 'IntelliJ IDEA Home',
    expectedWindowClass: 'SunAwtFrame', notBeforeUtc: new Date().toISOString(),
    expectedProcessStartUtc: new Date(Date.now() - 60 * 60_000).toISOString(),
    expectedWindowRect: { x: 100, y: 100, width: 400, height: 400 },
    action: { kind: 'click', intent: 'synthetic Ctrl+click', screenX: 200, screenY: 240,
      modifiers: ['Control'], requireHover: true } };
}
function run(input, mode) {
  fs.mkdirSync(privateRoot, { recursive: true });
  const folder = fs.mkdtempSync(path.join(privateRoot, 'synthetic-input-'));
  try {
    const data = structuredClone(input);
    data.fixtureId = path.basename(folder);
    data.fixturePath = path.join(folder, 'idea-project');
    data.publicFixtureConfirmed = true;
    fs.mkdirSync(data.fixturePath);
    data.outputDirectory ||= path.join(folder, 'capture');
    const file = path.join(folder, 'request.json');
    fs.writeFileSync(file, JSON.stringify(data));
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
  const recovery = run(input, '-SelfTestRecovery');
  assert.equal(recovery.status, 0, recovery.stderr);
  const [plans, prefixes, nonempty] = JSON.parse(recovery.stdout).recoverySelfTest.split(':').map(Number);
  assert.equal(plans, 5);
  assert.equal(prefixes, 27);
  assert.ok(nonempty > 0);
  assert.equal(JSON.parse(recovery.stdout).noTargetRefused, true);
});
test('stale target and outside click are rejected before any input', { skip: !windows }, () => {
  const stale = request();
  stale.notBeforeUtc = new Date(Date.now() - 11 * 60_000).toISOString();
  assert.notEqual(run(stale, '-ValidateOnly').status, 0);
  const outside = request();
  outside.action.screenX = 700;
  assert.notEqual(run(outside, '-ValidateOnly').status, 0);
  const olderProcess = request();
  assert.equal(run(olderProcess, '-ValidateOnly').status, 0);
  const impossibleStart = request();
  impossibleStart.expectedProcessStartUtc = new Date(Date.now() + 60_000).toISOString();
  assert.notEqual(run(impossibleStart, '-ValidateOnly').status, 0);
  const publicOutput = request();
  publicOutput.outputDirectory = path.resolve(path.dirname(script), '../docs/leak');
  assert.notEqual(run(publicOutput, '-ValidateOnly').status, 0);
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
test('Control hover accepts only a bounded Control hold and never runs in validation', { skip: !windows }, () => {
  const hover = request();
  hover.action = { kind: 'controlHover', intent: 'inspect method link',
    screenX: 200, screenY: 240, modifiers: ['Control'], hoverMillis: 700 };
  const valid = run(hover, '-ValidateOnly');
  assert.equal(valid.status, 0, valid.stderr);
  assert.equal(JSON.parse(valid.stdout).inputEventsSent, 0);
  const compile = run(hover, '-CompileOnly');
  assert.equal(compile.status, 0, compile.stderr);
  const invalid = structuredClone(hover);
  invalid.action.modifiers = ['Control', 'Alt'];
  assert.notEqual(run(invalid, '-ValidateOnly').status, 0);
  invalid.action.modifiers = ['Control'];
  invalid.action.hoverMillis = 5000;
  assert.notEqual(run(invalid, '-ValidateOnly').status, 0);
  const noTarget = run(hover, '-AllowInput');
  assert.notEqual(noTarget.status, 0);
  assert.match(noTarget.stderr, /executable is missing/);
});

test('continuous Control hover and click is bounded and compiles without input', { skip: !windows }, () => {
  const continuous = request();
  continuous.action = { kind: 'controlHoverClick', intent: 'open method declaration',
    screenX: 200, screenY: 240, modifiers: ['Control'], hoverMillis: 700 };
  assert.equal(run(continuous, '-ValidateOnly').status, 0);
  assert.equal(run(continuous, '-CompileOnly').status, 0);
  const noControl = structuredClone(continuous);
  noControl.action.modifiers = [];
  assert.notEqual(run(noControl, '-ValidateOnly').status, 0);
  const tooLong = structuredClone(continuous);
  tooLong.action.hoverMillis = 1001;
  assert.notEqual(run(tooLong, '-ValidateOnly').status, 0);
  const noTarget = run(continuous, '-AllowInput');
  assert.notEqual(noTarget.status, 0);
  assert.match(noTarget.stderr, /executable is missing/);
});
