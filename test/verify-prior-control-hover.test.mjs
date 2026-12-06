import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../research/captures/paired');
const verifier = path.resolve(path.dirname(fileURLToPath(import.meta.url)),
  'verify-prior-control-hover.test.ps1');
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const write = (file, value) => fs.writeFileSync(file,
  typeof value === 'string' ? value : JSON.stringify(value));
const stamp = delta => new Date(Date.now() + delta).toISOString();

function fixture(t) {
  fs.mkdirSync(root, { recursive: true });
  const folder = fs.mkdtempSync(path.join(root, 'synthetic-hover-link-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const hover = path.join(folder, 'hover');
  const click = path.join(folder, 'click');
  const fixturePath = path.join(folder, 'idea-project');
  fs.mkdirSync(hover);
  fs.mkdirSync(click);
  fs.mkdirSync(fixturePath);
  const fixtureId = path.basename(folder);
  const start = stamp(-3600_000);
  const rect = { x: 100, y: 100, width: 400, height: 400 };
  const beforeWindow = { hwnd: 123456, title: 'Synthetic.java',
    class: 'SyntheticFrame', rect };
  const hoverAction = { kind: 'controlHover', intent: 'Inspect Java method link',
    screenX: 200, screenY: 240, modifiers: ['Control'], hoverMillis: 700 };
  const clickRequest = { schemaVersion: 1, product: 'idea', channel: 'referenceInstalled',
    version: 'synthetic', mode: 'java', fixtureId, fixturePath, outputDirectory: click,
    expectedProcessPath: 'C:\\Synthetic\\idea64.exe', expectedProcessStartUtc: start,
    expectedPid: 999999, expectedWindowHandle: 123456,
    expectedWindowTitle: 'Synthetic.java', expectedWindowClass: 'SyntheticFrame',
    expectedWindowRect: rect, action: { kind: 'click', intent: 'Go to declaration',
      screenX: 200, screenY: 240, modifiers: ['Control'], requireHover: true,
      priorHoverObservationPath: path.join(hover, 'observation.json') } };
  const clickBefore = { capturedAtUtc: stamp(-1000), pid: 999999, hwnd: 123456,
    fixtureId, fixturePath, beforeWindow };
  for (const name of ['before.png', 'after.png', 'before-craft-ui.json',
    'after-craft-ui.json', 'hover.png', 'hover-craft-ui.json']) {
    write(path.join(hover, name), 'synthetic-' + name);
  }
  const part = name => ({ path: name, sha256: hash(path.join(hover, name)) });
  const hoverCapture = { image: part('hover.png'), craftUi: part('hover-craft-ui.json') };
  const before = { schemaVersion: 1, pid: 999999, hwnd: 123456, product: 'idea',
    fixtureId, fixturePath, beforeWindow, action: hoverAction,
    processStartUtc: start, capturedAtUtc: stamp(-6000),
    capture: { before: part('before.png') }, beforeCraftUi: part('before-craft-ui.json') };
  const input = { schemaVersion: 1, kind: 'controlHover', actionOutcome: 'unreviewed',
    product: 'idea', expectedPid: 999999, expectedWindowHandle: 123456,
    expectedProcessPath: clickRequest.expectedProcessPath, expectedProcessStartUtc: start,
    fixtureId, fixturePath, inputEventsSent: 3, inputEventsExpected: 3,
    recoveryEventsSent: 0, recoveryEventsExpected: 0, foregroundPidAfter: 999999,
    targetMatchedImmediatelyBefore: true, exactTargetMaintained: true,
    controlReleased: true, watchdogFired: false, action: hoverAction,
    hoverCapture, completedAtUtc: stamp(-5000) };
  const manifest = { schemaVersion: 1, assessment: 'unreviewed',
    product: 'idea', channel: 'referenceInstalled', version: 'synthetic', mode: 'java',
    fixtureId, fixturePath, publicFixtureConfirmed: true,
    action: hoverAction, beforeWindow, viewport: { width: 400, height: 400 },
    inputEventsSent: 3, inputEventsExpected: 3, hoverCapture,
    capture: { before: part('before.png'), after: part('after.png') },
    craftUi: { before: part('before-craft-ui.json'), after: part('after-craft-ui.json') },
    recordedAtUtc: stamp(-4000) };
  const inputPath = path.join(hover, 'input.json');
  const beforePath = path.join(hover, 'before-state.json');
  const manifestPath = path.join(hover, 'observation.json');
  const requestPath = path.join(click, 'request.json');
  const clickBeforePath = path.join(click, 'before-state.json');
  write(beforePath, before);
  write(inputPath, input);
  manifest.beforeStateSha256 = hash(beforePath);
  manifest.inputLogSha256 = hash(inputPath);
  write(manifestPath, manifest);
  write(requestPath, clickRequest);
  write(clickBeforePath, clickBefore);
  const run = () => spawnSync('pwsh', ['-NoProfile', '-File', verifier,
    '-RequestPath', requestPath, '-BeforePath', clickBeforePath], { encoding: 'utf8' });
  const rewriteInput = () => { write(inputPath, input); manifest.inputLogSha256 = hash(inputPath);
    write(manifestPath, manifest); };
  return { folder, hover, click, fixtureId, clickRequest, clickBefore, input, manifest,
    inputPath, manifestPath, requestPath, clickBeforePath, run, rewriteInput };
}

test('recent same-window and same-coordinate Control hover can authorize one click',
  { skip: process.platform !== 'win32' }, t => {
    const item = fixture(t);
    const result = item.run();
    assert.equal(result.status, 0, result.stderr);
    const link = JSON.parse(result.stdout);
    assert.equal(link.path, item.manifestPath);
    assert.equal(link.sha256, hash(item.manifestPath));
  });

test('stale or incomplete Control hover is rejected', { skip: process.platform !== 'win32' }, t => {
  const item = fixture(t);
  item.input.completedAtUtc = stamp(-180_000);
  item.manifest.recordedAtUtc = stamp(-179_000);
  item.rewriteInput();
  assert.notEqual(item.run().status, 0);
  item.input.completedAtUtc = stamp(-5000);
  item.manifest.recordedAtUtc = stamp(-4000);
  item.input.watchdogFired = true;
  item.rewriteInput();
  assert.notEqual(item.run().status, 0);
});

test('a different window or coordinate is rejected', { skip: process.platform !== 'win32' }, t => {
  const item = fixture(t);
  item.clickRequest.expectedWindowHandle = 654321;
  write(item.requestPath, item.clickRequest);
  assert.notEqual(item.run().status, 0);
  item.clickRequest.expectedWindowHandle = 123456;
  item.clickRequest.action.screenX = 201;
  write(item.requestPath, item.clickRequest);
  assert.notEqual(item.run().status, 0);
});

test('changed hover pixels or edited input log cannot authorize click',
  { skip: process.platform !== 'win32' }, t => {
    const item = fixture(t);
    write(path.join(item.hover, 'hover.png'), 'tampered pixels');
    assert.notEqual(item.run().status, 0);
    write(path.join(item.hover, 'hover.png'), 'synthetic-hover.png');
    item.input.exactTargetMaintained = false;
    write(item.inputPath, item.input);
    assert.notEqual(item.run().status, 0);
  });
