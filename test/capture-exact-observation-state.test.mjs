import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../scripts/capture-exact-observation-state.ps1');
const privateRoot = path.resolve(path.dirname(script), '../research/captures/paired');
const windows = process.platform === 'win32';
test('After may change title and bounds but must keep the exact window identity',
  { skip: !windows }, () => {
    const helper = path.resolve(path.dirname(script), '../test/exact-observation-window-matcher.test.ps1');
    const result = spawnSync('pwsh', ['-NoProfile', '-File', helper], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  });
function request(folder) {
  return {
    schemaVersion: 1, product: 'idea', channel: 'referenceInstalled',
    version: 'synthetic-probe-only', mode: 'java', fixtureId: path.basename(folder),
    fixturePath: path.join(folder, 'idea-project'), publicFixtureConfirmed: true,
    requirementId: 'IDEA-WF-LOCAL-OPEN-001', gate: 'dialogOrPopup',
    recordPath: 'docs/synthetic-probe-only.md',
    expectedProcessPath: 'C:\\Synthetic\\idea64.exe', expectedPid: 999999,
    expectedWindowHandle: 123456, expectedWindowTitle: 'Synthetic Probe',
    expectedWindowClass: 'SyntheticFrame', notBeforeUtc: new Date().toISOString(),
    expectedProcessStartUtc: new Date(Date.now() - 60 * 60_000).toISOString(),
    expectedWindowRect: { x: 100, y: 100, width: 400, height: 400 },
    outputDirectory: path.join(folder, 'capture'),
    action: { kind: 'keyChord', intent: 'open synthetic dialog', key: 'S', modifiers: ['Control', 'Alt'] }
  };
}
function run(transform, mode) {
  fs.mkdirSync(privateRoot, { recursive: true });
  const folder = fs.mkdtempSync(path.join(privateRoot, 'synthetic-capture-'));
  try {
    fs.mkdirSync(path.join(folder, 'idea-project'));
    const data = request(folder);
    if (transform) transform(data);
    const file = path.join(folder, 'request.json');
    fs.writeFileSync(file, JSON.stringify(data));
    const result = spawnSync('pwsh', ['-NoProfile', '-File', script, '-RequestPath', file, ...mode],
      { encoding: 'utf8' });
    return { ...result, captureExists: fs.existsSync(data.outputDirectory) };
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
}

test('capture request validates and Win32 interop compiles without app interaction', { skip: !windows }, () => {
  const valid = run(null, ['-ValidateOnly']);
  assert.equal(valid.status, 0, valid.stderr);
  assert.equal(JSON.parse(valid.stdout).capturePerformed, false);
  assert.equal(valid.captureExists, false);
  const compile = run(null, ['-CompileOnly']);
  assert.equal(compile.status, 0, compile.stderr);
  assert.equal(JSON.parse(compile.stdout).capturePerformed, false);
  assert.equal(compile.captureExists, false);
});

test('capture rejects stale target, product/channel mismatch and absent executable', { skip: !windows }, () => {
  const olderProcess = run(null, ['-ValidateOnly']);
  assert.equal(olderProcess.status, 0, olderProcess.stderr);
  assert.notEqual(run(data => { data.notBeforeUtc = new Date(Date.now() - 11 * 60_000).toISOString(); },
    ['-ValidateOnly']).status, 0);
  assert.notEqual(run(data => { data.expectedProcessStartUtc = new Date(Date.now() + 60_000).toISOString(); },
    ['-ValidateOnly']).status, 0);
  assert.notEqual(run(data => { data.channel = 'rocketbrainInstalled'; }, ['-ValidateOnly']).status, 0);
  assert.notEqual(run(data => { data.publicFixtureConfirmed = false; }, ['-ValidateOnly']).status, 0);
  assert.notEqual(run(data => { data.outputDirectory = path.resolve(path.dirname(script), '../docs/leak'); },
    ['-ValidateOnly']).status, 0);
  const absent = run(null, []);
  assert.notEqual(absent.status, 0);
  assert.match(absent.stderr, /executable is missing/);
  assert.equal(absent.captureExists, false);
});
test('Control hover capture request validates without screen capture', { skip: !windows }, () => {
  const hover = run(data => { data.action = { kind: 'controlHover', intent: 'inspect method link',
    screenX: 200, screenY: 240, modifiers: ['Control'], hoverMillis: 700 }; }, ['-ValidateOnly']);
  assert.equal(hover.status, 0, hover.stderr);
  assert.equal(JSON.parse(hover.stdout).capturePerformed, false);
  assert.equal(hover.captureExists, false);
});

test('continuous Control hover and click capture request validates without screen capture',
  { skip: !windows }, () => {
    const result = run(data => { data.action = { kind: 'controlHoverClick',
      intent: 'open method declaration', screenX: 200, screenY: 240,
      modifiers: ['Control'], hoverMillis: 700 }; }, ['-ValidateOnly']);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.captureExists, false);
  });
