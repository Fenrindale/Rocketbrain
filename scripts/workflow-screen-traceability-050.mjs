#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourcePaths = {
  workflows: 'docs/requirements-coverage-ledger-20261202-workflowGroups-0001.json',
  screens: 'docs/requirements-coverage-ledger-20261202-p0ScreenContracts-0001.json',
  baselineA: 'docs/requirements-coverage-ledger-20261202-baselineFeatures-0001.json',
  baselineB: 'docs/requirements-coverage-ledger-20261202-baselineFeatures-0002.json',
  proposals: 'docs/workflow-screen-proposals-050.json',
  discoveredProposals: 'docs/workflow-screen-candidates-068.json',
  sourceEvidence: 'docs/workflow-static-source-evidence-078.json',
};
const destination = join(root, 'docs/workflow-screen-traceability-050.json');
const read = pathname => readFileSync(join(root, pathname));
const data = Object.fromEntries(Object.entries(sourcePaths).map(([key, pathname]) => [key, JSON.parse(read(pathname))]));
const workflows = data.workflows.items;
const screens = data.screens.items;
const baselines = [...data.baselineA.items, ...data.baselineB.items];
const proposals = [...data.proposals.proposals, ...data.discoveredProposals.proposals];
const sourceEvidence = data.sourceEvidence;
const gateKeys = ['entryPoint', 'enabledConditions', 'dialogOrPopup', 'inputAndCancel',
  'errorOutcome', 'successOutcome', 'restartOrPersistence'];
const sha256 = value => createHash('sha256').update(value).digest('hex');
const unique = values => [...new Set(values)].sort();
const assertUniqueIds = (rows, label) => {
  const ids = rows.map(row => row.id);
  assert.equal(new Set(ids).size, ids.length, label + ' duplicate IDs');
};
const assertGates = (row, label) => {
  assert.deepEqual(Object.keys(row.acceptance).sort(), [...gateKeys].sort(), label + ' gate keys');
  for (const gate of gateKeys) assert.ok(typeof row.acceptance[gate] === 'string' &&
    row.acceptance[gate].trim(), label + ' empty ' + gate);
};

assert.equal(workflows.length, 184);
assert.equal(screens.length, 46);
assert.equal(baselines.length, 216);
assert.equal(proposals.length, 5);
assertUniqueIds(workflows, 'workflow');
assertUniqueIds(screens, 'screen');
assertUniqueIds(baselines, 'baseline');
assertUniqueIds(proposals, 'proposal');
const workflowById = new Map(workflows.map(row => [row.id, row]));
const baselineIds = new Set(baselines.map(row => row.id));
const screenIdsByWorkflow = new Map(workflows.map(row => [row.id, []]));
const proposalIdsByWorkflow = new Map(workflows.map(row => [row.id, []]));
assert.equal(sourceEvidence.schemaVersion, 1);
assert.ok(Array.isArray(sourceEvidence.rows));
assertUniqueIds(sourceEvidence.rows, 'source evidence');
const sourceEvidenceById = new Map(sourceEvidence.rows.map(row => [row.id, row]));

for (const row of workflows) assertGates(row, row.id);
for (const row of screens) {
  assertGates(row, row.id);
  for (const id of row.relatedWorkflowGroupIds) {
    assert.ok(workflowById.has(id), row.id + ' unknown workflow ' + id);
    screenIdsByWorkflow.get(id).push(row.id);
  }
  assert.equal(row.currentVerification, 'not-observed', row.id + ' installed state changed');
}
const promotedProposals = proposals.filter(row => screenIdsByWorkflow.get(row.workflowId).length);
assert.deepEqual(promotedProposals.map(row => [row.id, ...screenIdsByWorkflow.get(row.workflowId)]), [
  ['P0-SCREEN-CAND-IDEA-DECLARATION-NAVIGATION-070', 'P0-SCREEN-046'],
], 'historical proposal promotion changed');
for (const row of proposals.filter(row => !screenIdsByWorkflow.get(row.workflowId).length)) {
  assertGates(row, row.id);
  assert.ok(workflowById.has(row.workflowId), row.id + ' unknown workflow');
  assert.ok(row.officialUrls.length && row.officialUrls.every(url =>
    url.startsWith('https://www.jetbrains.com/help/')), row.id + ' ungrounded official URL');
  assert.equal(row.priority, workflowById.get(row.workflowId).priority);
  assert.equal(screenIdsByWorkflow.get(row.workflowId).length, 0,
    row.id + ' duplicates an existing selected screen');
  proposalIdsByWorkflow.get(row.workflowId).push(row.id);
}
for (const row of sourceEvidence.rows) {
  const workflow = workflowById.get(row.id);
  assert.ok(workflow && ['P1', 'P2'].includes(workflow.priority),
    row.id + ' is not a canonical P1 or P2 workflow');
  assert.equal(screenIdsByWorkflow.get(row.id).length, 0, row.id + ' already has a selected screen');
  assert.equal(row.sourceStatus, 'partial', row.id + ' source status is not bounded');
  assert.ok(typeof row.boundedClaim === 'string' && row.boundedClaim.trim(), row.id + ' missing bounded claim');
  assert.ok(Array.isArray(row.evidence) && row.evidence.length, row.id + ' missing source evidence');
  for (const item of row.evidence) {
    assert.ok(typeof item.path === 'string' && typeof item.symbol === 'string' && item.symbol.trim(),
      row.id + ' invalid source evidence');
    const absolute = resolve(root, item.path);
    assert.ok(absolute.startsWith(root + '\\') || absolute.startsWith(root + '/'),
      row.id + ' source evidence escapes repository');
    assert.ok(existsSync(absolute) && readFileSync(absolute, 'utf8').includes(item.symbol),
      row.id + ' source evidence is stale: ' + item.path);
  }
}

const officialUrls = provenance => {
  const urls = [];
  const add = value => {
    if (typeof value === 'string') urls.push(value);
    else if (Array.isArray(value)) value.forEach(add);
    else if (value && typeof value === 'object') Object.values(value).forEach(add);
  };
  add(provenance?.officialUrls);
  add(provenance?.detailedContractOfficialUrls);
  add(provenance?.officialEvidence?.map(item => item.url));
  return unique(urls);
};
const rows = workflows.map(workflow => {
  const selectedScreenIds = unique(screenIdsByWorkflow.get(workflow.id));
  const overlay = sourceEvidenceById.get(workflow.id);
  const directSourcePaths = unique([...(workflow.historicalEvidence?.rocketbrainStaticProgress?.evidence ?? []),
    ...(overlay?.evidence.map(item => item.path) ?? [])]);
  const provenancePaths = unique([workflow.provenance?.sourceFile,
    workflow.provenance?.acceptanceFile, workflow.provenance?.detailedContractFile].filter(Boolean));
  for (const pathname of [...directSourcePaths, ...provenancePaths]) {
    assert.ok(existsSync(join(root, pathname)), workflow.id + ' missing evidence path ' + pathname);
  }
  const related = (workflow.relatedBaselineFeatureIds ?? []).filter(id => typeof id === 'string');
  const classification = selectedScreenIds.length ? 'screen-covered' :
    directSourcePaths.length ? 'source-only' : 'missing-or-uncertain';
  const paired = workflow.currentVerification?.pairedSameConditions;
  const pairedAcceptedGateCount = paired ? gateKeys.filter(key => paired[key] === 'observed').length : 0;
  assert.equal(pairedAcceptedGateCount, 0, workflow.id + ' has new installed acceptance');
  return {
    id: workflow.id,
    product: workflow.product,
    priority: workflow.priority,
    title: workflow.title,
    classification,
    selectedScreenIds,
    proposedScreenIds: unique(proposalIdsByWorkflow.get(workflow.id)),
    relatedBaselineFeatureIds: unique(related.filter(id => baselineIds.has(id))),
    relatedOtherRequirementIds: unique(related.filter(id => !baselineIds.has(id))),
    directWorkflowSourcePaths: directSourcePaths,
    ...(overlay && { boundedSourceClaim: overlay.boundedClaim, sourceStatus: overlay.sourceStatus }),
    provenancePaths,
    officialUrls: officialUrls(workflow.provenance),
    pairedInstalledAcceptedGateCount: pairedAcceptedGateCount,
  };
});
const count = kind => rows.filter(row => row.classification === kind).length;
const result = {
  schemaVersion: 1,
  asOf: '2026-12-04',
  meaning: 'Screen-covered means an explicit selected screen contract link, not completed implementation or installed parity. Source-only is bounded or partial workflow-level static evidence without a selected screen, not full behavior or installed parity. Missing-or-uncertain means no selected screen or workflow-level source evidence; baseline context can still exist.',
  sourceSha256: Object.fromEntries(Object.entries(sourcePaths).map(([key, pathname]) =>
    [pathname, sha256(read(pathname))])),
  counts: {
    workflowGroups: rows.length,
    selectedScreenContracts: screens.length,
    screenCovered: count('screen-covered'),
    sourceOnly: count('source-only'),
    missingOrUncertain: count('missing-or-uncertain'),
    p0ScreenCovered: rows.filter(row => row.priority === 'P0' && row.classification === 'screen-covered').length,
    proposedScreenContracts: proposals.length - promotedProposals.length,
    pairedInstalledAcceptedWorkflowGates: rows.reduce((sum, row) =>
      sum + row.pairedInstalledAcceptedGateCount, 0),
    pairedInstalledAcceptedSelectedScreenGates: 0,
  },
  rows,
};
assert.equal(result.counts.p0ScreenCovered, 21);
assert.equal(result.counts.screenCovered + result.counts.sourceOnly +
  result.counts.missingOrUncertain, rows.length);
const encoded = JSON.stringify(result, null, 2) + '\n';
if (process.argv.includes('--check')) {
  assert.ok(existsSync(destination), 'traceability output missing');
  assert.equal(readFileSync(destination, 'utf8'), encoded, 'traceability output is stale');
  console.log(`Workflow traceability valid: ${rows.length} workflows; ${result.counts.screenCovered} screen-linked; ${result.counts.sourceOnly} source-only; ${result.counts.missingOrUncertain} unresolved.`);
} else {
  writeFileSync(destination, encoded);
  console.log(`Wrote ${destination}`);
}
