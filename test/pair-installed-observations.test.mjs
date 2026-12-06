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
  fs.writeFileSync(path.join(item.folder, 'hover.png'), 'changed pixels');
  assert.notEqual(item.run().status, 0);
});
