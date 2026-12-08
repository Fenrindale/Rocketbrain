import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../scripts/pair-installed-observations.mjs');
const privateRoot = path.resolve(path.dirname(script), '../research/captures/paired');
function fixture() {
  fs.mkdirSync(privateRoot, { recursive: true });
  const folder = fs.mkdtempSync(path.join(privateRoot, 'synthetic-pair-'));
  const fixtureId = path.basename(folder);
  fs.mkdirSync(path.join(folder, 'idea-project'));
  fs.mkdirSync(path.join(folder, 'rocketbrain-project'));
  const image = Buffer.from('synthetic captured pixels');
  fs.writeFileSync(path.join(folder, 'before.png'), image);
  fs.writeFileSync(path.join(folder, 'after.png'), image);
  fs.writeFileSync(path.join(folder, 'before-craft-ui.json'), '{}');
  fs.writeFileSync(path.join(folder, 'after-craft-ui.json'), '{}');
  const hash = createHash('sha256').update(image).digest('hex');
  const treeHash = createHash('sha256').update('{}').digest('hex');
  const base = { schemaVersion: 1, assessment: 'unreviewed', requirementId: 'P0-SCREEN-046',
    gate: 'successOutcome', fixtureId, mode: 'java', publicFixtureConfirmed: true,
    recordPath: 'docs/java-navigation-paired-review.md',
    version: 'IntelliJ IDEA 2026.3', viewport: { width: 1379, height: 982 },
    action: { kind: 'click', intent: 'Go to declaration', modifiers: ['Control'] },
    inputEventsSent: 5, inputEventsExpected: 5,
    capture: { before: { path: 'before.png', sha256: hash }, after: { path: 'after.png', sha256: hash } },
    craftUi: { before: { path: 'before-craft-ui.json', sha256: treeHash },
      after: { path: 'after-craft-ui.json', sha256: treeHash } } };
  const reference = path.join(folder, 'reference.json');
  const rocketbrain = path.join(folder, 'rocketbrain.json');
  fs.writeFileSync(reference, JSON.stringify({ ...base, channel: 'referenceInstalled', product: 'idea',
    fixturePath: path.join(folder, 'idea-project') }));
  fs.writeFileSync(rocketbrain, JSON.stringify({ ...base, channel: 'rocketbrainInstalled',
    product: 'rocketbrain', version: 'Rocketbrain 0.88.0',
    fixturePath: path.join(folder, 'rocketbrain-project') }));
  const run = () => spawnSync(process.execPath, [script, reference, rocketbrain,
    path.join(folder, 'pair.json'), 'docs/java-navigation-paired-review.md'], { encoding: 'utf8' });
  return { folder, fixtureId, reference, rocketbrain, run };
}
function linkedFixture() {
  const item = fixture();
  const completedAtUtc = new Date(Date.now() - 5000).toISOString();
  const recordedAtUtc = new Date(Date.now() - 4000).toISOString();
  const clickBeforeAtUtc = new Date(Date.now() - 1000).toISOString();
  const beforeWindow = { hwnd: 42, title: 'Synthetic.java', class: 'SyntheticFrame',
    rect: { x: 10, y: 20, width: 1379, height: 982 } };
  const hoverAction = { kind: 'controlHover', intent: 'Inspect method link',
    screenX: 200, screenY: 240, modifiers: ['Control'], hoverMillis: 700 };
  const slots = [];
  for (const [name, source] of [['reference', item.reference], ['rocketbrain', item.rocketbrain]]) {
    const clickDir = path.join(item.folder, name + '-click');
    const hoverDir = path.join(item.folder, name + '-hover');
    fs.mkdirSync(clickDir);
    fs.mkdirSync(hoverDir);
    const base = JSON.parse(fs.readFileSync(source, 'utf8'));
    for (const directory of [clickDir, hoverDir]) {
      for (const file of ['before.png', 'after.png', 'before-craft-ui.json',
        'after-craft-ui.json']) fs.copyFileSync(path.join(item.folder, file), path.join(directory, file));
    }
    fs.writeFileSync(path.join(hoverDir, 'hover.png'), 'synthetic hover pixels');
    fs.writeFileSync(path.join(hoverDir, 'hover-craft-ui.json'), '{}');
    const part = file => ({ path: file,
      sha256: createHash('sha256').update(fs.readFileSync(path.join(hoverDir, file))).digest('hex') });
    const hoverCapture = { image: part('hover.png'), craftUi: part('hover-craft-ui.json') };
    const pid = name === 'reference' ? 101 : 202;
    const processPath = name === 'reference' ? 'C:\\Synthetic\\idea64.exe' :
      'C:\\Synthetic\\Rocketbrain.exe';
    const start = new Date(Date.now() - 3600_000).toISOString();
    const hoverBefore = { pid, hwnd: 42, product: base.product, fixtureId: base.fixtureId,
      fixturePath: base.fixturePath, beforeWindow, action: hoverAction, processStartUtc: start };
    const hoverInput = { schemaVersion: 1, kind: 'controlHover',
      actionOutcome: 'unreviewed', product: base.product, fixtureId: base.fixtureId,
      fixturePath: base.fixturePath, expectedPid: pid, expectedWindowHandle: 42,
      expectedProcessPath: processPath, expectedProcessStartUtc: start,
      inputEventsSent: 3, inputEventsExpected: 3, foregroundPidAfter: pid,
      watchdogFired: false, exactTargetMaintained: true, controlReleased: true,
      hoverCapture, action: hoverAction, completedAtUtc };
    const inputPath = path.join(hoverDir, 'input.json');
    const beforePath = path.join(hoverDir, 'before-state.json');
    fs.writeFileSync(beforePath, JSON.stringify(hoverBefore));
    fs.writeFileSync(inputPath, JSON.stringify(hoverInput));
    const hoverManifest = { ...base, action: hoverAction, beforeWindow,
      inputEventsSent: 3, inputEventsExpected: 3, hoverCapture,
      capture: { before: part('before.png'), after: part('after.png') },
      craftUi: { before: part('before-craft-ui.json'), after: part('after-craft-ui.json') },
      beforeStateSha256: createHash('sha256').update(fs.readFileSync(beforePath)).digest('hex'),
      inputLogSha256: createHash('sha256').update(fs.readFileSync(inputPath)).digest('hex'),
      recordedAtUtc };
    const hoverPath = path.join(hoverDir, 'observation.json');
    fs.writeFileSync(hoverPath, JSON.stringify(hoverManifest));
    const priorHoverEvidence = { path: hoverPath,
      sha256: createHash('sha256').update(fs.readFileSync(hoverPath)).digest('hex'),
      completedAtUtc, recordedAtUtc };
    const clickAction = { kind: 'click', intent: 'Go to declaration',
      screenX: 200, screenY: 240, modifiers: ['Control'], requireHover: true,
      priorHoverObservationPath: hoverPath };
    const clickBeforePath = path.join(clickDir, 'before-state.json');
    const clickInputPath = path.join(clickDir, 'input.json');
    fs.writeFileSync(clickBeforePath, JSON.stringify({ capturedAtUtc: clickBeforeAtUtc,
      pid, hwnd: 42, beforeWindow }));
    const clickInput = { kind: 'click', actionOutcome: 'unreviewed',
      product: base.product, fixtureId: base.fixtureId, fixturePath: base.fixturePath,
      expectedPid: pid, expectedWindowHandle: 42, expectedProcessPath: processPath,
      expectedProcessStartUtc: start, action: clickAction, priorHoverEvidence,
      inputEventsSent: 5, inputEventsExpected: 5,
      recoveryEventsSent: 0, recoveryEventsExpected: 0,
      targetMatchedImmediatelyBefore: true, foregroundPidAfter: pid };
    fs.writeFileSync(clickInputPath, JSON.stringify(clickInput));
    const clickManifest = { ...base, action: clickAction, beforeWindow,
      beforeCapturedAtUtc: clickBeforeAtUtc, priorHoverEvidence,
      beforeStateSha256: createHash('sha256').update(fs.readFileSync(clickBeforePath)).digest('hex'),
      inputLogSha256: createHash('sha256').update(fs.readFileSync(clickInputPath)).digest('hex') };
    const clickPath = path.join(clickDir, 'observation.json');
    fs.writeFileSync(clickPath, JSON.stringify(clickManifest));
    slots.push({ clickPath, clickDir, hoverPath, hoverDir, hoverManifest, clickManifest,
      hoverInput, clickInput, inputPath, clickInputPath, priorHoverEvidence });
  }
  const run = () => spawnSync(process.execPath, [script, slots[0].clickPath,
    slots[1].clickPath, path.join(item.folder, 'linked-pair.json'),
    'docs/java-navigation-paired-review.md'], { encoding: 'utf8' });
  return { ...item, slots, run };
}
test('same-fixture captures become an unreviewed pair, never an accepted gate', t => {
  const item = fixture();
  t.after(() => fs.rmSync(item.folder, { recursive: true, force: true }));
  const result = item.run();
  assert.equal(result.status, 0, result.stderr);
  const pair = JSON.parse(fs.readFileSync(path.join(item.folder, 'pair.json'), 'utf8'));
  assert.equal(pair.assessment, 'unreviewed');
  assert.equal(pair.pairedSameConditionsAccepted, false);
  assert.equal(pair.requirementId, 'P0-SCREEN-046');
  assert.equal(pair.fixtureId, item.fixtureId);
});

test('different resulting window bounds retain the same initial viewport pair', t => {
  const item = fixture();
  t.after(() => fs.rmSync(item.folder, { recursive: true, force: true }));
  for (const [manifest, width] of [[item.reference, 1200], [item.rocketbrain, 1250]]) {
    const data = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    data.afterWindow = { hwnd: 42, title: 'After.java', class: 'SyntheticFrame',
      rect: { x: 15, y: 25, width, height: 850 } };
    data.capture.after.width = width;
    data.capture.after.height = 850;
    fs.writeFileSync(manifest, JSON.stringify(data));
  }
  const result = item.run();
  assert.equal(result.status, 0, result.stderr);
  const pair = JSON.parse(fs.readFileSync(path.join(item.folder, 'pair.json'), 'utf8'));
  assert.deepEqual(pair.viewport, { width: 1379, height: 982 });
});
test('different fixture and viewport cannot be paired', t => {
  const item = fixture();
  t.after(() => fs.rmSync(item.folder, { recursive: true, force: true }));
  const changed = JSON.parse(fs.readFileSync(item.rocketbrain, 'utf8'));
  changed.fixtureId = 'another-project';
  changed.viewport.width = 1200;
  fs.writeFileSync(item.rocketbrain, JSON.stringify(changed));
  const result = item.run();
  assert.notEqual(result.status, 0);
  assert.equal(fs.existsSync(path.join(item.folder, 'pair.json')), false);
});
test('a changed image or partial input dispatch cannot become a pair', t => {
  const item = fixture();
  t.after(() => fs.rmSync(item.folder, { recursive: true, force: true }));
  fs.writeFileSync(path.join(item.folder, 'after.png'), Buffer.from('different pixels'));
  assert.notEqual(item.run().status, 0);
  const image = Buffer.from('synthetic captured pixels');
  fs.writeFileSync(path.join(item.folder, 'after.png'), image);
  const changed = JSON.parse(fs.readFileSync(item.reference, 'utf8'));
  changed.inputEventsSent = 2;
  fs.writeFileSync(item.reference, JSON.stringify(changed));
  assert.notEqual(item.run().status, 0);
  assert.equal(fs.existsSync(path.join(item.folder, 'pair.json')), false);
});

test('a public output path or unconfirmed fixture cannot become evidence', t => {
  const item = fixture();
  t.after(() => fs.rmSync(item.folder, { recursive: true, force: true }));
  const leakedOutput = path.resolve(path.dirname(script), '../docs/synthetic-pair-leak.json');
  const outside = spawnSync(process.execPath, [script, item.reference, item.rocketbrain,
    leakedOutput, 'docs/java-navigation-paired-review.md'], { encoding: 'utf8' });
  assert.notEqual(outside.status, 0);
  assert.equal(fs.existsSync(leakedOutput), false);
  const changed = JSON.parse(fs.readFileSync(item.reference, 'utf8'));
  changed.publicFixtureConfirmed = false;
  fs.writeFileSync(item.reference, JSON.stringify(changed));
  assert.notEqual(item.run().status, 0);
  assert.equal(fs.existsSync(path.join(item.folder, 'pair.json')), false);
});

test('Control hover pair requires screen pixels and Craft UI evidence', t => {
  const item = fixture();
  t.after(() => fs.rmSync(item.folder, { recursive: true, force: true }));
  const hoverPixels = Buffer.from('synthetic Control-held hover pixels');
  const hoverTree = Buffer.from('{"role":"synthetic-hover"}');
  fs.writeFileSync(path.join(item.folder, 'hover.png'), hoverPixels);
  fs.writeFileSync(path.join(item.folder, 'hover-craft-ui.json'), hoverTree);
  const capture = { image: { path: 'hover.png', sha256: createHash('sha256').update(hoverPixels).digest('hex') },
    craftUi: { path: 'hover-craft-ui.json', sha256: createHash('sha256').update(hoverTree).digest('hex') } };
  for (const manifest of [item.reference, item.rocketbrain]) {
    const data = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    data.action = { kind: 'controlHover', intent: 'inspect method link',
      screenX: 200, screenY: 240, modifiers: ['Control'], hoverMillis: 700 };
    data.inputEventsSent = data.inputEventsExpected = 3;
    data.hoverCapture = capture;
    fs.writeFileSync(manifest, JSON.stringify(data));
  }
  assert.equal(item.run().status, 0);
  assert.equal(JSON.parse(fs.readFileSync(path.join(item.folder, 'pair.json'), 'utf8')).assessment, 'unreviewed');
  fs.rmSync(path.join(item.folder, 'pair.json'));
  for (const manifest of [item.reference, item.rocketbrain]) {
    const data = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    delete data.hoverCapture.craftUi;
    fs.writeFileSync(manifest, JSON.stringify(data));
  }
  assert.notEqual(item.run().status, 0);
  for (const manifest of [item.reference, item.rocketbrain]) {
    const data = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    data.hoverCapture.craftUi = capture.craftUi;
    fs.writeFileSync(manifest, JSON.stringify(data));
  }
  fs.writeFileSync(path.join(item.folder, 'hover.png'), 'changed pixels');
  assert.notEqual(item.run().status, 0);
});

test('continuous Control hover and click pair requires evidence that Control stayed held', t => {
  const item = linkedFixture();
  t.after(() => fs.rmSync(item.folder, { recursive: true, force: true }));
  const action = { kind: 'controlHoverClick', intent: 'Go to declaration',
    screenX: 200, screenY: 240, modifiers: ['Control'], hoverMillis: 700 };
  for (const slot of item.slots) {
    fs.copyFileSync(path.join(slot.hoverDir, 'hover.png'), path.join(slot.clickDir, 'hover.png'));
    const manifest = JSON.parse(fs.readFileSync(slot.clickPath, 'utf8'));
    const input = JSON.parse(fs.readFileSync(slot.clickInputPath, 'utf8'));
    const hoverCapture = {
      image: { path: 'hover.png', sha256: createHash('sha256')
        .update(fs.readFileSync(path.join(slot.clickDir, 'hover.png'))).digest('hex') },
      craftUi: null
    };
    Object.assign(input, { kind: action.kind, action, hoverCapture,
      watchdogFired: false, exactTargetMaintained: true, controlReleased: true,
      leftReleased: true, controlHeldThroughClick: true,
      clickTargetMatchedImmediatelyBefore: true,
      completedAtUtc: new Date().toISOString() });
    delete input.priorHoverEvidence;
    fs.writeFileSync(slot.clickInputPath, JSON.stringify(input));
    Object.assign(manifest, { action, hoverCapture, recordedAtUtc: new Date().toISOString(),
      inputLogSha256: createHash('sha256').update(fs.readFileSync(slot.clickInputPath)).digest('hex') });
    delete manifest.priorHoverEvidence;
    fs.writeFileSync(slot.clickPath, JSON.stringify(manifest));
  }
  const complete = item.run();
  assert.equal(complete.status, 0, complete.stderr);
  fs.rmSync(path.join(item.folder, 'linked-pair.json'));
  const slot = item.slots[1];
  const input = JSON.parse(fs.readFileSync(slot.clickInputPath, 'utf8'));
  input.controlHeldThroughClick = false;
  fs.writeFileSync(slot.clickInputPath, JSON.stringify(input));
  const manifest = JSON.parse(fs.readFileSync(slot.clickPath, 'utf8'));
  manifest.inputLogSha256 = createHash('sha256')
    .update(fs.readFileSync(slot.clickInputPath)).digest('hex');
  fs.writeFileSync(slot.clickPath, JSON.stringify(manifest));
  const incomplete = item.run();
  assert.notEqual(incomplete.status, 0);
  assert.match(incomplete.stderr, /Continuous Control hold/);
});

test('Ctrl+click pair requires a sealed, recent Control hover link on both sides', t => {
  const item = linkedFixture();
  t.after(() => fs.rmSync(item.folder, { recursive: true, force: true }));
  const result = item.run();
  assert.equal(result.status, 0, result.stderr);
  const pair = JSON.parse(fs.readFileSync(path.join(item.folder, 'linked-pair.json'), 'utf8'));
  assert.equal(pair.assessment, 'unreviewed');
  assert.equal(pair.pairedSameConditionsAccepted, false);
});

test('Ctrl+click pair accepts only equivalent full-resolution UTC spellings', t => {
  const item = linkedFixture();
  t.after(() => fs.rmSync(item.folder, { recursive: true, force: true }));
  const slot = item.slots[0];
  const padded = value => value.replace(/(\.\d{3})Z$/, '$10000Z');
  slot.clickManifest.priorHoverEvidence = {
    ...slot.priorHoverEvidence,
    completedAtUtc: padded(slot.priorHoverEvidence.completedAtUtc),
    recordedAtUtc: padded(slot.priorHoverEvidence.recordedAtUtc)
  };
  fs.writeFileSync(slot.clickPath, JSON.stringify(slot.clickManifest));
  assert.equal(item.run().status, 0);
  fs.rmSync(path.join(item.folder, 'linked-pair.json'));
  slot.clickManifest.priorHoverEvidence.completedAtUtc =
    slot.clickManifest.priorHoverEvidence.completedAtUtc.replace(/0Z$/, '1Z');
  fs.writeFileSync(slot.clickPath, JSON.stringify(slot.clickManifest));
  const altered = item.run();
  assert.notEqual(altered.status, 0);
  assert.match(altered.stderr, /sealed prior Control hover link/);
});

test('Ctrl+click pair compares sealed Before capture timestamps as instants', t => {
  const item = linkedFixture();
  t.after(() => fs.rmSync(item.folder, { recursive: true, force: true }));
  const slot = item.slots[0];
  slot.clickManifest.beforeCapturedAtUtc =
    slot.clickManifest.beforeCapturedAtUtc.replace(/(\.\d{3})Z$/, '$10000Z');
  fs.writeFileSync(slot.clickPath, JSON.stringify(slot.clickManifest));
  assert.equal(item.run().status, 0);
  fs.rmSync(path.join(item.folder, 'linked-pair.json'));
  slot.clickManifest.beforeCapturedAtUtc =
    slot.clickManifest.beforeCapturedAtUtc.replace(/0Z$/, '1Z');
  fs.writeFileSync(slot.clickPath, JSON.stringify(slot.clickManifest));
  const altered = item.run();
  assert.notEqual(altered.status, 0);
  assert.match(altered.stderr, /Click Before state differs/);
});

test('Ctrl+click pair rejects an absent prior hover', t => {
  const item = linkedFixture();
  t.after(() => fs.rmSync(item.folder, { recursive: true, force: true }));
  const slot = item.slots[0];
  delete slot.clickManifest.priorHoverEvidence;
  fs.writeFileSync(slot.clickPath, JSON.stringify(slot.clickManifest));
  const result = item.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /lacks its sealed prior Control hover link/);
});

test('Ctrl+click pair rejects a prior hover that was stale at click time', t => {
  const item = linkedFixture();
  t.after(() => fs.rmSync(item.folder, { recursive: true, force: true }));
  const slot = item.slots[0];
  slot.hoverInput.completedAtUtc = new Date(Date.now() - 180_000).toISOString();
  slot.hoverManifest.recordedAtUtc = new Date(Date.now() - 179_000).toISOString();
  fs.writeFileSync(slot.inputPath, JSON.stringify(slot.hoverInput));
  slot.hoverManifest.inputLogSha256 = createHash('sha256').update(
    fs.readFileSync(slot.inputPath)).digest('hex');
  fs.writeFileSync(slot.hoverPath, JSON.stringify(slot.hoverManifest));
  slot.priorHoverEvidence.sha256 = createHash('sha256').update(
    fs.readFileSync(slot.hoverPath)).digest('hex');
  slot.priorHoverEvidence.completedAtUtc = slot.hoverInput.completedAtUtc;
  slot.priorHoverEvidence.recordedAtUtc = slot.hoverManifest.recordedAtUtc;
  fs.writeFileSync(slot.clickInputPath, JSON.stringify(slot.clickInput));
  slot.clickManifest.inputLogSha256 = createHash('sha256').update(
    fs.readFileSync(slot.clickInputPath)).digest('hex');
  fs.writeFileSync(slot.clickPath, JSON.stringify(slot.clickManifest));
  const result = item.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /hover was stale at click time/);
});

test('Ctrl+click pair rejects tampered hover pixels', t => {
  const item = linkedFixture();
  t.after(() => fs.rmSync(item.folder, { recursive: true, force: true }));
  const slot = item.slots[0];
  fs.writeFileSync(path.join(slot.hoverDir, 'hover.png'), 'changed pixels');
  const result = item.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Recorded evidence changed/);
});
