'use strict';

// Read-only queue for the canonical P0 screen gates. Capturing and accepting a
// gate remain separate, human-reviewed operations.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const manifestPath = path.join(root, 'docs/requirements-coverage-ledger-20261202.json');
const observationsPath = path.join(root, 'docs/requirements-observations-20261202.json');
const channels = ['referenceInstalled', 'rocketbrainInstalled', 'pairedSameConditions'];
const statuses = ['observed', 'failed', 'blocked', 'not-applicable'];
const productNames = { 'IntelliJ IDEA': 'idea', DataGrip: 'datagrip' };

function fail(message) { throw new Error(message); }

function options(args) {
  const choice = { product: 'all', screen: null, gate: null, format: 'json', limit: 20, summary: false };
  for (let index = 0; index < args.length; index++) {
    const key = args[index];
    if (key === '--all') { choice.limit = Infinity; continue; }
    if (key === '--summary') { choice.summary = true; continue; }
    if (!['--product', '--screen', '--gate', '--format', '--limit'].includes(key) || index + 1 >= args.length) {
      fail('Usage: node scripts/plan-paired-screen-gates.js [--product idea|datagrip|all] [--screen P0-SCREEN-NNN] [--gate gateKey] [--limit N|--all] [--summary] [--format json|md]');
    }
    choice[key.slice(2)] = args[++index];
  }
  if (!['idea', 'datagrip', 'all'].includes(choice.product) ||
      !['json', 'md'].includes(choice.format) ||
      choice.screen !== null && !/^P0-SCREEN-\d{3}$/.test(choice.screen)) {
    fail('Unknown product, format, or screen ID.');
  }
  if (choice.limit !== Infinity) {
    const requested = Number(choice.limit);
    if (!Number.isSafeInteger(requested) || requested < 1 || requested > 322) fail('Limit must be 1..322.');
    choice.limit = requested;
  }
  return choice;
}

function ledgerScreens(manifest) {
  const section = manifest.sections?.p0ScreenContracts;
  if (section?.kind !== 'array' || !Number.isInteger(section.count) || !Array.isArray(section.shards)) {
    fail('P0 screen section is missing from the canonical ledger.');
  }
  const screens = [];
  for (const shard of section.shards) {
    if (!/^docs\/requirements-coverage-ledger-20261202-p0ScreenContracts-\d{4}\.json$/.test(shard.path) ||
        shard.start !== screens.length || !Number.isInteger(shard.count) || !Number.isInteger(shard.bytes) ||
        !/^[a-f0-9]{64}$/.test(shard.sha256)) fail('P0 screen shard metadata is invalid.');
    const bytes = fs.readFileSync(path.join(root, shard.path));
    if (bytes.length !== shard.bytes || crypto.createHash('sha256').update(bytes).digest('hex') !== shard.sha256) {
      fail(`Canonical P0 screen shard changed: ${shard.path}`);
    }
    const document = JSON.parse(bytes);
    if (document.section !== 'p0ScreenContracts' || document.start !== shard.start ||
        !Array.isArray(document.items) || document.items.length !== shard.count) {
      fail('P0 screen shard content differs from the manifest.');
    }
    screens.push(...document.items);
  }
  if (screens.length !== section.count) fail('P0 screen contract count differs from the manifest.');
  const gateKeys = manifest.ledgerMetadata?.gateKeys;
  if (!Array.isArray(gateKeys) || gateKeys.length !== 7 || new Set(gateKeys).size !== gateKeys.length) {
    fail('Canonical seven-gate vocabulary is missing.');
  }
  const seen = new Set();
  for (const screen of screens) {
    if (!/^P0-SCREEN-\d{3}$/.test(screen.id) || seen.has(screen.id) ||
        !productNames[screen.product] || screen.priority !== 'P0' ||
        !gateKeys.every(key => typeof screen.acceptance?.[key] === 'string' && screen.acceptance[key].trim())) {
      fail(`Incomplete or duplicate P0 screen contract: ${screen.id}`);
    }
    seen.add(screen.id);
  }
  return { screens, gateKeys };
}

function observationIndex(observations, screenIds, gateKeys) {
  const index = new Map();
  for (const observation of observations.observations || []) {
    if (!screenIds.has(observation.requirementId)) continue;
    if (!channels.includes(observation.channel) || !gateKeys.includes(observation.gate) ||
        !statuses.includes(observation.status) || !observation.evidence?.recordPath ||
        !observation.evidence?.fixtureId || !observation.evidence?.version) {
      fail('A P0 screen observation has an invalid channel, gate, status, or evidence.');
    }
    const key = `${observation.requirementId}|${observation.gate}|${observation.channel}`;
    if (index.has(key)) fail(`Duplicate P0 screen observation: ${key}`);
    index.set(key, observation);
  }
  return index;
}

function plan(args) {
  const choice = options(args);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const observations = JSON.parse(fs.readFileSync(observationsPath, 'utf8'));
  const { screens, gateKeys } = ledgerScreens(manifest);
  const index = observationIndex(observations, new Set(screens.map(screen => screen.id)), gateKeys);
  const selected = screens.filter(screen => (choice.product === 'all' || productNames[screen.product] === choice.product) &&
    (choice.screen === null || screen.id === choice.screen));
  if (choice.screen && selected.length !== 1) fail('Requested P0 screen is absent or belongs to another product.');
  if (choice.gate !== null && !gateKeys.includes(choice.gate)) fail('Requested gate is not canonical.');
  const rows = [];
  for (const screen of selected) for (const gate of gateKeys) {
    if (choice.gate && gate !== choice.gate) continue;
    const current = Object.fromEntries(channels.map(channel => [channel,
      index.get(`${screen.id}|${gate}|${channel}`)?.status || 'not-observed']));
    if (current.pairedSameConditions === 'observed' &&
        (current.referenceInstalled !== 'observed' || current.rocketbrainInstalled !== 'observed')) {
      fail(`Accepted pair lacks both observed sides: ${screen.id}/${gate}`);
    }
    rows.push({ screenId: screen.id, product: productNames[screen.product], title: screen.title,
      gate, criterion: screen.acceptance[gate], current,
      officialUrls: screen.provenance?.officialUrls || [],
      suggestedRecordPath: `docs/paired-${screen.id.toLowerCase()}-review.md`,
      requiresManualActionAndVisualReview: true });
  }
  const summary = { selectedScreens: selected.length, selectedGateContracts: rows.length,
    referenceObserved: rows.filter(row => row.current.referenceInstalled === 'observed').length,
    rocketbrainObserved: rows.filter(row => row.current.rocketbrainInstalled === 'observed').length,
    pairedObserved: rows.filter(row => row.current.pairedSameConditions === 'observed').length,
    pendingPairedReview: rows.filter(row => row.current.pairedSameConditions !== 'observed').length,
    returnedGateContracts: choice.summary ? 0 : Math.min(rows.length, choice.limit) };
  return { summary, gates: choice.summary ? [] : rows.slice(0, choice.limit),
    note: 'This is a read-only plan. It does not capture a screen, dispatch input, or accept a gate.' };
}

function markdown(result) {
  const escape = value => String(value).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const lines = ['# P0 installed screen observation queue', '',
    `${result.summary.selectedScreens} screens; ${result.summary.selectedGateContracts} gates; ` +
      `${result.summary.pairedObserved} paired accepted; ${result.summary.pendingPairedReview} pending.`, '',
    '| Screen | Product | Gate | Reference | Rocketbrain | Pair | Criterion |',
    '| --- | --- | --- | --- | --- | --- | --- |'];
  for (const row of result.gates) lines.push(`| ${escape(row.screenId)} | ${escape(row.product)} | ` +
    `${escape(row.gate)} | ${escape(row.current.referenceInstalled)} | ` +
    `${escape(row.current.rocketbrainInstalled)} | ${escape(row.current.pairedSameConditions)} | ` +
    `${escape(row.criterion)} |`);
  lines.push('', 'This queue does not send input or accept a gate.', '');
  return lines.join('\n');
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    const result = plan(args);
    process.stdout.write(options(args).format === 'md' ? markdown(result) : `${JSON.stringify(result, null, 2)}\n`);
  } catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
}

module.exports = { plan, markdown };
