import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

// This packages two private, same-fixture recordings for review. It never
// accepts a requirement gate or edits the public observations ledger.
const [referencePath, rocketbrainPath, outputPath, publicRecordPath] = process.argv.slice(2);
if (!referencePath || !rocketbrainPath || !outputPath || !publicRecordPath) {
  throw Error('Usage: node pair-installed-observations.mjs <reference.json> <rocketbrain.json> <fresh-output.json> <docs/record.md>');
}
if (!/^docs\/[a-zA-Z0-9._/-]+\.md$/.test(publicRecordPath) || publicRecordPath.includes('..')) {
  throw Error('Choose a future public docs/*.md review record.');
}
const privateRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../research/captures/paired');
if (!fs.existsSync(privateRoot) || fs.lstatSync(privateRoot).isSymbolicLink()) {
  throw Error('Create a real private research/captures/paired directory first.');
}
const realRoot = fs.realpathSync(privateRoot);
function assertNoLinks(absolute) {
  let cursor = privateRoot;
  for (const part of path.relative(privateRoot, absolute).split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, part);
    if (fs.existsSync(cursor) && fs.lstatSync(cursor).isSymbolicLink()) {
      throw Error('Observation evidence path contains a symbolic link or junction.');
    }
  }
}
function privatePath(file, mustExist) {
  const absolute = path.resolve(file);
  const relative = path.relative(privateRoot, absolute);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    throw Error('Observation files must stay under this worktree private research/captures/paired directory.');
  }
  assertNoLinks(absolute);
  const realParent = fs.realpathSync(path.dirname(absolute));
  const realRelative = path.relative(realRoot, realParent);
  if (realRelative === '..' || realRelative.startsWith('..' + path.sep) || path.isAbsolute(realRelative)) {
    throw Error('Observation parent resolves outside private evidence.');
  }
  if (mustExist && (!fs.existsSync(absolute) || !fs.lstatSync(absolute).isFile() ||
      fs.lstatSync(absolute).isSymbolicLink())) {
    throw Error('Observation evidence must be a private regular file.');
  }
  return absolute;
}
function privateDirectory(directory) {
  const absolute = path.resolve(directory);
  const relative = path.relative(privateRoot, absolute);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative) ||
      !fs.existsSync(absolute) || !fs.statSync(absolute).isDirectory()) {
    throw Error('Fixture must be an existing private directory.');
  }
  assertNoLinks(absolute);
  const realRelative = path.relative(realRoot, fs.realpathSync(absolute));
  if (realRelative === '..' || realRelative.startsWith('..' + path.sep) || path.isAbsolute(realRelative)) {
    throw Error('Fixture resolves outside private evidence.');
  }
  return absolute;
}
const target = privatePath(outputPath, false);
if (fs.existsSync(target) || !fs.existsSync(path.dirname(target))) {
  throw Error('Choose an unused output file in an existing private evidence folder.');
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// PowerShell can serialize an ISO UTC timestamp with or without trailing
// fractional zeros. Compare the full fractional instant, not its spelling or
// Date.parse's millisecond-rounded result.
function sameUtcInstant(left, right) {
  const canonical = value => {
    if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return null;
    const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?Z$/.exec(value);
    return match ? `${match[1]}.${(match[2] || '').padEnd(9, '0')}` : null;
  };
  const a = canonical(left), b = canonical(right);
  return a !== null && a === b;
}
function samePriorHoverEvidence(left, right) {
  return left?.path === right?.path && left?.sha256 === right?.sha256 &&
    sameUtcInstant(left?.completedAtUtc, right?.completedAtUtc) &&
    sameUtcInstant(left?.recordedAtUtc, right?.recordedAtUtc);
}
function load(file, channel) {
  const absolute = privatePath(file, true);
  const data = JSON.parse(fs.readFileSync(absolute, 'utf8'));
  if (data.schemaVersion !== 1 || data.channel !== channel || data.assessment !== 'unreviewed' ||
      !data.requirementId || !data.gate || !data.fixtureId || !data.version ||
      data.publicFixtureConfirmed !== true || !data.fixturePath ||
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
  const fixture = privateDirectory(data.fixturePath);
  if (path.basename(path.dirname(fixture)).toLowerCase() !== data.fixtureId.toLowerCase()) {
    throw Error('Fixture directory differs from its recorded ID.');
  }
  function verifyHash(item, label) {
    if (!item?.path || !/^[a-zA-Z0-9._-]+$/.test(item.path) ||
        !/^[a-f0-9]{64}$/.test(item.sha256)) {
      throw Error('Recording lacks a private file hash: ' + label);
    }
    const actual = createHash('sha256').update(fs.readFileSync(privatePath(
      path.join(path.dirname(absolute), item.path), true)))
      .digest('hex');
    if (actual !== item.sha256) throw Error('Recorded evidence changed: ' + label);
  }
  for (const key of ['before', 'after']) {
    verifyHash(data.capture[key], `capture.${key}`);
    verifyHash(data.craftUi[key], `craftUi.${key}`);
  }
  let input = null, beforeState = null;
  const observedHover = ['controlHover', 'controlHoverClick'].includes(data.action.kind);
  if (observedHover &&
      data.beforeStateSha256 && data.inputLogSha256 ||
      data.action.kind === 'click' && data.action.requireHover === true) {
    verifyHash({ path: 'before-state.json', sha256: data.beforeStateSha256 }, 'beforeState');
    verifyHash({ path: 'input.json', sha256: data.inputLogSha256 }, 'inputLog');
    input = JSON.parse(fs.readFileSync(privatePath(
      path.join(path.dirname(absolute), 'input.json'), true), 'utf8'));
    beforeState = JSON.parse(fs.readFileSync(privatePath(
      path.join(path.dirname(absolute), 'before-state.json'), true), 'utf8'));
    if (input.actionOutcome !== 'unreviewed' ||
        input.product !== data.product || input.fixtureId !== data.fixtureId ||
        input.fixturePath !== data.fixturePath ||
        !same(input.action, data.action)) {
      throw Error('Recorded input differs from the sealed observation.');
    }
  }
  if (data.capture.dialog) verifyHash(data.capture.dialog, 'capture.dialog');
  if (observedHover) {
    if (!data.hoverCapture?.image ||
        data.action.kind === 'controlHover' && !data.hoverCapture.craftUi) {
      throw Error('Control hover screen or required Craft UI tree is missing.');
    }
    verifyHash(data.hoverCapture.image, 'hoverCapture.image');
    if (data.hoverCapture.craftUi) {
      verifyHash(data.hoverCapture.craftUi, 'hoverCapture.craftUi');
    }
    if (data.action.kind === 'controlHoverClick' && !input) {
      throw Error('Continuous Control hover and click requires sealed input evidence.');
    }
    const expectedEvents = data.action.kind === 'controlHoverClick' ? 5 : 3;
    if (input && (input.kind !== data.action.kind || input.inputEventsSent !== expectedEvents ||
        input.inputEventsExpected !== expectedEvents || input.watchdogFired !== false ||
        input.exactTargetMaintained !== true || input.controlReleased !== true ||
        input.foregroundPidAfter !== input.expectedPid ||
        beforeState.pid !== input.expectedPid ||
        beforeState.hwnd !== input.expectedWindowHandle ||
        !same(beforeState.beforeWindow, data.beforeWindow) ||
        !same(input.hoverCapture, data.hoverCapture) ||
        !Number.isFinite(Date.parse(input.completedAtUtc)) ||
        !Number.isFinite(Date.parse(data.recordedAtUtc)))) {
      throw Error('Sealed Control hover did not finish with valid evidence.');
    }
    if (data.action.kind === 'controlHoverClick' &&
        (input.leftReleased !== true || input.controlHeldThroughClick !== true ||
         input.clickTargetMatchedImmediatelyBefore !== true ||
         input.recoveryEventsSent !== input.recoveryEventsExpected ||
         data.inputEventsSent !== 5 || data.inputEventsExpected !== 5)) {
      throw Error('Continuous Control hold, hover and click were not fully observed.');
    }
  }
  if (data.action.kind === 'click' && data.action.requireHover === true) {
    const prior = data.priorHoverEvidence;
    if (!prior?.path || prior.path !== data.action.priorHoverObservationPath ||
        !/^[a-f0-9]{64}$/.test(prior.sha256 || '') ||
        !samePriorHoverEvidence(input.priorHoverEvidence, prior) ||
        !Number.isFinite(Date.parse(data.beforeCapturedAtUtc))) {
      throw Error('Click lacks its sealed prior Control hover link.');
    }
    if (input.kind !== 'click' ||
        input.inputEventsSent !== data.inputEventsSent ||
        input.inputEventsExpected !== data.inputEventsExpected ||
        input.targetMatchedImmediatelyBefore !== true ||
        input.foregroundPidAfter !== input.expectedPid ||
        input.recoveryEventsSent !== input.recoveryEventsExpected) {
      throw Error('Click input was not fully dispatched on its exact target.');
    }
    if (!sameUtcInstant(beforeState.capturedAtUtc, data.beforeCapturedAtUtc) ||
        beforeState.pid !== input.expectedPid ||
        beforeState.hwnd !== input.expectedWindowHandle ||
        !same(beforeState.beforeWindow, data.beforeWindow)) {
      throw Error('Click Before state differs from its sealed hover link.');
    }
    const priorFile = privatePath(prior.path, true);
    const actualHash = createHash('sha256').update(fs.readFileSync(priorFile)).digest('hex');
    if (actualHash !== prior.sha256) throw Error('Prior Control hover record changed after click.');
    const hover = load(priorFile, channel);
    if (!hover.input) throw Error('Prior Control hover lacks sealed input evidence.');
    const earlier = hover.data;
    const completed = Date.parse(hover.input.completedAtUtc);
    const recorded = Date.parse(earlier.recordedAtUtc);
    const clickBefore = Date.parse(data.beforeCapturedAtUtc);
    if (earlier.action.kind !== 'controlHover' ||
        earlier.product !== data.product || earlier.version !== data.version ||
        earlier.mode !== data.mode || earlier.fixtureId !== data.fixtureId ||
        earlier.fixturePath !== data.fixturePath ||
        !same(earlier.beforeWindow, data.beforeWindow) ||
        earlier.action.screenX !== data.action.screenX ||
        earlier.action.screenY !== data.action.screenY ||
        hover.input.expectedPid !== input.expectedPid ||
        hover.input.expectedWindowHandle !== input.expectedWindowHandle ||
        hover.input.expectedProcessPath?.toLowerCase() !==
          input.expectedProcessPath?.toLowerCase() ||
        hover.input.expectedProcessStartUtc !== input.expectedProcessStartUtc ||
        !sameUtcInstant(prior.completedAtUtc, hover.input.completedAtUtc) ||
        !sameUtcInstant(prior.recordedAtUtc, earlier.recordedAtUtc) ||
        !Number.isFinite(completed) || !Number.isFinite(recorded) ||
        completed > recorded || recorded > clickBefore ||
        clickBefore - completed > 120_000) {
      throw Error('Click and prior Control hover differ or the hover was stale at click time.');
    }
  }
  return { absolute, data, input };
}
const reference = load(referencePath, 'referenceInstalled');
const rocketbrain = load(rocketbrainPath, 'rocketbrainInstalled');
const left = reference.data, right = rocketbrain.data;
if (left.requirementId !== right.requirementId || left.gate !== right.gate ||
    left.fixtureId !== right.fixtureId || left.mode !== right.mode ||
    left.recordPath !== publicRecordPath || right.recordPath !== publicRecordPath ||
    !same(left.viewport, right.viewport) ||
    !same({
      kind: left.action.kind, intent: left.action.intent, key: left.action.key,
      modifiers: left.action.modifiers || [], requireHover: left.action.requireHover || false,
      screenX: left.action.screenX, screenY: left.action.screenY,
      hoverMillis: left.action.hoverMillis
    }, {
      kind: right.action.kind, intent: right.action.intent, key: right.action.key,
      modifiers: right.action.modifiers || [], requireHover: right.action.requireHover || false,
      screenX: right.action.screenX, screenY: right.action.screenY,
      hoverMillis: right.action.hoverMillis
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
    beforeSha256: left.capture.before.sha256, afterSha256: left.capture.after.sha256,
    hoverSha256: left.hoverCapture?.image?.sha256 || null },
  rocketbrain: { product: right.product, version: right.version, manifest: rocketbrain.absolute,
    beforeSha256: right.capture.before.sha256, afterSha256: right.capture.after.sha256,
    hoverSha256: right.hoverCapture?.image?.sha256 || null },
  reviewRequired: ['Compare before and after pixels', 'Inspect popup and cancellation outcomes',
    'Confirm the actual target action and state change', 'Write the public review record']
};
fs.writeFileSync(target, JSON.stringify(pair, null, 2) + '\n', { flag: 'wx' });
process.stdout.write(JSON.stringify({ output: target, assessment: pair.assessment,
  pairedSameConditionsAccepted: pair.pairedSameConditionsAccepted }) + '\n');
