import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

// This packages two private, same-fixture recordings for review. It never
// accepts a requirement gate or edits the public observations ledger.
const [referencePath, rocketbrainPath, outputPath, publicRecordPath] = process.argv.slice(2);
if (!referencePath || !rocketbrainPath || !outputPath || !publicRecordPath) {
  throw Error('Usage: node pair-installed-observations.mjs <reference.json> <rocketbrain.json> <fresh-output.json> <docs/record.md>');
}
if (!/^docs\/[a-zA-Z0-9._/-]+\.md$/.test(publicRecordPath) || publicRecordPath.includes('..')) {
  throw Error('Choose a future public docs/*.md review record.');
}
const target = path.resolve(outputPath);
if (fs.existsSync(target) || !fs.existsSync(path.dirname(target))) {
  throw Error('Choose an unused output file in an existing private evidence folder.');
}
function load(file, channel) {
  const absolute = path.resolve(file);
  const data = JSON.parse(fs.readFileSync(absolute, 'utf8'));
  if (data.schemaVersion !== 1 || data.channel !== channel || data.assessment !== 'unreviewed' ||
      !data.requirementId || !data.gate || !data.fixtureId || !data.version ||
      !data.action?.kind || !data.capture?.before || !data.capture?.after ||
      !data.craftUi?.before || !data.craftUi?.after ||
      !Number.isInteger(data.viewport?.width) || !Number.isInteger(data.viewport?.height) ||
      data.viewport.width < 100 || data.viewport.height < 100) {
    throw Error('Recording is incomplete or has already been assessed: ' + absolute);
  }
  if (channel === 'referenceInstalled' && !['idea', 'datagrip'].includes(data.product) ||
      channel === 'rocketbrainInstalled' && data.product !== 'rocketbrain') {
    throw Error('Recording product does not match its evidence channel.');
  }
  function verifyHash(item, label) {
    if (!item?.path || !/^[a-zA-Z0-9._-]+$/.test(item.path) ||
        !/^[a-f0-9]{64}$/.test(item.sha256)) {
      throw Error('Recording lacks a private file hash: ' + label);
    }
    const actual = createHash('sha256').update(fs.readFileSync(path.join(path.dirname(absolute), item.path)))
      .digest('hex');
    if (actual !== item.sha256) throw Error('Recorded evidence changed: ' + label);
  }
  for (const key of ['before', 'after']) {
    verifyHash(data.capture[key], `capture.${key}`);
    verifyHash(data.craftUi[key], `craftUi.${key}`);
  }
  if (data.capture.dialog) verifyHash(data.capture.dialog, 'capture.dialog');
  return { absolute, data };
}
const reference = load(referencePath, 'referenceInstalled');
const rocketbrain = load(rocketbrainPath, 'rocketbrainInstalled');
const left = reference.data, right = rocketbrain.data;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
if (left.requirementId !== right.requirementId || left.gate !== right.gate ||
    left.fixtureId !== right.fixtureId || left.mode !== right.mode ||
    left.recordPath !== publicRecordPath || right.recordPath !== publicRecordPath ||
    !same(left.viewport, right.viewport) ||
    !same({
      kind: left.action.kind, intent: left.action.intent, key: left.action.key,
      modifiers: left.action.modifiers || [], requireHover: left.action.requireHover || false,
      screenX: left.action.screenX, screenY: left.action.screenY
    }, {
      kind: right.action.kind, intent: right.action.intent, key: right.action.key,
      modifiers: right.action.modifiers || [], requireHover: right.action.requireHover || false,
      screenX: right.action.screenX, screenY: right.action.screenY
    })) {
  throw Error('The recordings do not have the same fixture, viewport, mode, and intended input.');
}
if (left.action.kind !== 'none' &&
    (left.inputEventsSent !== left.inputEventsExpected || right.inputEventsSent !== right.inputEventsExpected ||
      left.inputEventsExpected < 1 || right.inputEventsExpected < 1)) {
  throw Error('Input dispatch is incomplete in at least one recording.');
}
const pair = {
  schemaVersion: 1,
  assessment: 'unreviewed',
  pairedSameConditionsAccepted: false,
  requirementId: left.requirementId,
  gate: left.gate,
  fixtureId: left.fixtureId,
  mode: left.mode,
  viewport: left.viewport,
  inputIntent: left.action.intent,
  publicRecordPath,
  reference: { product: left.product, version: left.version, manifest: reference.absolute,
    beforeSha256: left.capture.before.sha256, afterSha256: left.capture.after.sha256 },
  rocketbrain: { product: right.product, version: right.version, manifest: rocketbrain.absolute,
    beforeSha256: right.capture.before.sha256, afterSha256: right.capture.after.sha256 },
  reviewRequired: ['Compare before and after pixels', 'Inspect popup and cancellation outcomes',
    'Confirm the actual target action and state change', 'Write the public review record']
};
fs.writeFileSync(target, JSON.stringify(pair, null, 2) + '\n', { flag: 'wx' });
process.stdout.write(JSON.stringify({ output: target, assessment: pair.assessment,
  pairedSameConditionsAccepted: pair.pairedSameConditionsAccepted }) + '\n');
