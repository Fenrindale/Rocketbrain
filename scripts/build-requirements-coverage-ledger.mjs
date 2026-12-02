import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = 'docs/requirements-coverage-ledger-20261202.json';
const observationFile = 'docs/requirements-observations-20261202.json';
const gateKeys = [
  'entryPoint',
  'enabledConditions',
  'dialogOrPopup',
  'inputAndCancel',
  'errorOutcome',
  'successOutcome',
  'restartOrPersistence',
];
const ideaAcceptanceFiles = [
  'docs/idea-p0-acceptance-20261202.json',
  'docs/idea-p1-acceptance-a-20261202.json',
  'docs/idea-p1-acceptance-b-20261202.json',
  'docs/idea-p2-acceptance-a-20261202.json',
  'docs/idea-p2-acceptance-b-20261202.json',
];
const screenFiles = [
  'docs/p0-screen-contracts-provider-audit-20261202.md',
  'docs/p0-screen-contracts-round2-20261202.md',
  'docs/p0-screen-contracts-round3-20261202.md',
  'docs/p0-screen-contracts-round4-20261202.md',
  'docs/p0-screen-contracts-round5-20261202.md',
];
const gateLabels = {
  '진입': 'entryPoint',
  '활성': 'enabledConditions',
  '활성 조건': 'enabledConditions',
  '팝업': 'dialogOrPopup',
  '화면/팝업': 'dialogOrPopup',
  '팝업/배치': 'dialogOrPopup',
  '입력·취소': 'inputAndCancel',
  '입력/취소': 'inputAndCancel',
  '오류': 'errorOutcome',
  '성공': 'successOutcome',
  '재시작': 'restartOrPersistence',
};
// Screen contracts are acceptance overlays. Their IDs never add feature rows.
const screenBaselineLinks = [
  ['IDEA-001', 'IDEA-002', 'IDEA-014'],
  ['IDEA-073', 'IDEA-074'],
  ['IDEA-003'],
  ['DG-052', 'DG-054', 'DG-055', 'DG-056'],
  ['DG-047', 'DG-048'],
  ['IDEA-112', 'IDEA-113', 'IDEA-114'],
  ['IDEA-016'],
  ['IDEA-033'],
  ['DG-043', 'DG-044', 'DG-046'],
  ['DG-062', 'DG-063', 'DG-064'],
  ['IDEA-007', 'IDEA-037'],
  ['IDEA-069', 'IDEA-070', 'IDEA-071'],
  ['IDEA-075', 'IDEA-079', 'IDEA-080'],
  ['DG-017', 'DG-019', 'DG-022'],
  ['DG-055', 'DG-056', 'DG-057'],
  ['IDEA-090', 'IDEA-091'],
  ['IDEA-084', 'IDEA-085', 'IDEA-086'],
  ['DG-069', 'DG-070', 'DG-071', 'DG-072'],
  ['DG-078', 'DG-079', 'DG-081', 'DG-083'],
  ['DG-095', 'DG-096'],
  ['IDEA-057', 'IDEA-073'],
  ['IDEA-093'],
  ['IDEA-042', 'IDEA-071'],
  ['DG-060', 'DG-061'],
  ['DG-086', 'DG-087'],
];

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8'));
}

function emptyInstalledGates() {
  return Object.fromEntries(gateKeys.map((key) => [key, 'not-observed']));
}

function pendingAcceptance() {
  return Object.fromEntries(gateKeys.map((key) => [key, 'pending-detailed-contract']));
}

function currentVerification() {
  return {
    referenceInstalled: emptyInstalledGates(),
    rocketbrainInstalled: emptyInstalledGates(),
    pairedSameConditions: emptyInstalledGates(),
  };
}

function unique(items) {
  return [...new Set(items.filter(Boolean))];
}

function applyObservationOverlay(entries) {
  const overlay = readJson(observationFile);
  if (overlay.schemaVersion !== 1 || !Array.isArray(overlay.observations)) {
    throw new Error(`${observationFile}: expected schemaVersion 1 and observations array`);
  }
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const seen = new Set();
  for (const observation of overlay.observations) {
    const { requirementId, channel, gate, status, evidence } = observation;
    const entry = byId.get(requirementId);
    const key = `${requirementId}/${channel}/${gate}`;
    if (!entry) throw new Error(`Unknown observation requirement: ${requirementId}`);
    if (!['referenceInstalled', 'rocketbrainInstalled', 'pairedSameConditions'].includes(channel)) {
      throw new Error(`Unknown observation channel: ${key}`);
    }
    if (!gateKeys.includes(gate)) throw new Error(`Unknown observation gate: ${key}`);
    if (seen.has(key)) throw new Error(`Duplicate observation: ${key}`);
    seen.add(key);
    if (!['observed', 'failed', 'blocked', 'not-applicable'].includes(status)) {
      throw new Error(`Invalid observation status: ${key}/${status}`);
    }
    if (!evidence || !['version', 'fixtureId', 'recordPath'].every((field) =>
      typeof evidence[field] === 'string' && evidence[field].trim())) {
      throw new Error(`Observation lacks version, fixtureId or recordPath: ${key}`);
    }
    entry.currentVerification[channel][gate] = status;
    entry.currentEvidence ??= {};
    entry.currentEvidence[channel] ??= {};
    entry.currentEvidence[channel][gate] = evidence;
  }
  for (const entry of entries) {
    for (const gate of gateKeys) {
      const paired = entry.currentVerification.pairedSameConditions[gate];
      if (!['observed', 'failed'].includes(paired)) continue;
      const original = entry.currentVerification.referenceInstalled[gate];
      const rocketbrain = entry.currentVerification.rocketbrainInstalled[gate];
      if (original !== 'observed' || !['observed', 'failed'].includes(rocketbrain)) {
        throw new Error(`${entry.id}/${gate}: paired outcome requires reference observed and Rocketbrain observed or failed`);
      }
      if (paired === 'observed' && rocketbrain !== 'observed') {
        throw new Error(`${entry.id}/${gate}: paired observed requires both sides observed`);
      }
      const fixtures = [entry.currentEvidence.referenceInstalled[gate].fixtureId,
        entry.currentEvidence.rocketbrainInstalled[gate].fixtureId,
        entry.currentEvidence.pairedSameConditions[gate].fixtureId];
      if (new Set(fixtures).size !== 1) {
        throw new Error(`${entry.id}/${gate}: paired evidence requires the same fixtureId`);
      }
    }
  }
  return overlay.observations.length;
}

function applyProviderObservationOverlay(providers, stages) {
  const overlay = readJson(observationFile);
  if (!Array.isArray(overlay.providerObservations)) {
    throw new Error(`${observationFile}: expected providerObservations array`);
  }
  const byName = new Map(providers.map((provider) => [provider.provider, provider]));
  const seen = new Set();
  for (const observation of overlay.providerObservations) {
    const { provider, stage, channel, status, evidence } = observation;
    const key = `${provider}/${stage}/${channel}`;
    if (!byName.has(provider) || !stages.includes(stage)) throw new Error(`Unknown provider stage: ${key}`);
    if (!['referenceInstalled', 'rocketbrainInstalled', 'pairedSameConditions'].includes(channel)) {
      throw new Error(`Unknown provider observation channel: ${key}`);
    }
    if (seen.has(key)) throw new Error(`Duplicate provider observation: ${key}`);
    seen.add(key);
    if (!['observed', 'failed', 'blocked', 'not-applicable'].includes(status)) {
      throw new Error(`Invalid provider observation status: ${key}/${status}`);
    }
    if (!evidence || !['version', 'fixtureId', 'recordPath'].every((field) =>
      typeof evidence[field] === 'string' && evidence[field].trim())) {
      throw new Error(`Provider observation lacks evidence: ${key}`);
    }
    const cell = byName.get(provider).stages[stage];
    cell[channel] = status;
    cell.currentEvidence ??= {};
    cell.currentEvidence[channel] = evidence;
  }
  for (const provider of providers) {
    for (const stage of stages) {
      const cell = provider.stages[stage];
      if (!['observed', 'failed'].includes(cell.pairedSameConditions)) continue;
      if (cell.referenceInstalled !== 'observed'
        || !['observed', 'failed'].includes(cell.rocketbrainInstalled)
        || cell.pairedSameConditions === 'observed' && cell.rocketbrainInstalled !== 'observed') {
        throw new Error(`${provider.provider}/${stage}: paired result lacks observed source attempts`);
      }
      if (new Set(['referenceInstalled', 'rocketbrainInstalled', 'pairedSameConditions']
        .map((channel) => cell.currentEvidence[channel].fixtureId)).size !== 1) {
        throw new Error(`${provider.provider}/${stage}: paired evidence requires same fixtureId`);
      }
    }
  }
  return overlay.providerObservations.length;
}

function screenContracts() {
  const result = [];
  for (const sourceFile of screenFiles) {
    const text = fs.readFileSync(path.join(root, sourceFile), 'utf8');
    const headings = [...text.matchAll(/^## ([1-5])\. (.+)$/gm)];
    for (let index = 0; index < headings.length; index += 1) {
      const heading = headings[index];
      const section = text.slice(heading.index + heading[0].length,
        headings[index + 1]?.index ?? text.length);
      const acceptance = {};
      for (const [, label, value] of section.matchAll(/^\| ([^|]+) \| ([^|]+) \|\s*$/gm)) {
        const key = gateLabels[label.trim()];
        if (key) acceptance[key] = value.trim();
      }
      const number = result.length + 1;
      result.push({
        id: `P0-SCREEN-${String(number).padStart(3, '0')}`,
        unit: 'acceptance-overlay',
        product: heading[2].startsWith('DataGrip') ? 'DataGrip' : 'IntelliJ IDEA',
        title: heading[2],
        priority: 'P0',
        relatedBaselineFeatureIds: screenBaselineLinks[number - 1],
        acceptance,
        provenance: {
          sourceFile,
          sourceHeading: heading[0],
          officialUrls: unique([...section.matchAll(/\]\((https:\/\/www\.jetbrains\.com\/help\/[^)]+)\)/g)].map((match) => match[1])),
          rocketbrainStaticPaths: unique([...section.matchAll(/\b(?:src|desktop)\/[A-Za-z0-9._/-]+/g)].map((match) => match[0])),
          evidenceKinds: ['D: official documentation', 'S: Rocketbrain static source'],
        },
        currentVerification: currentVerification(),
      });
    }
  }
  return result;
}

export function buildRequirementsLedger() {
  const originalMatrixFile = 'research/feature-matrix/feature-matrix.json';
  const baselineFile = 'docs/reference-requirements-20261201.json';
  const ideaInventoryFile = 'docs/idea-functional-inventory-20261202.json';
  const dgInventoryFile = 'docs/datagrip-functional-inventory-20261202.json';
  const ideaCandidateFile = 'docs/idea-official-gap-triage-20261202.json';
  const dgCandidateFile = 'docs/datagrip-p0-topic-triage-20261202.json';
  const baseline = readJson(baselineFile);
  const ideaInventory = readJson(ideaInventoryFile);
  const dgInventory = readJson(dgInventoryFile);
  const ideaCandidates = readJson(ideaCandidateFile);
  const dgCandidates = readJson(dgCandidateFile);
  const originalInventory = new Map([...ideaInventory.rows, ...dgInventory.rows]
    .map((row) => [row.id, row]));
  const acceptanceById = new Map();
  for (const sourceFile of ideaAcceptanceFiles) {
    for (const candidate of readJson(sourceFile).candidates) {
      if (acceptanceById.has(candidate.id)) throw new Error(`Duplicate IDEA acceptance ID: ${candidate.id}`);
      acceptanceById.set(candidate.id, { ...candidate, sourceFile });
    }
  }

  const baselineFeatures = baseline.rows.map((row) => {
    const inventory = originalInventory.get(row.id);
    return {
      id: row.id,
      unit: 'baseline-feature',
      product: row.product,
      category: row.category,
      title: row.feature,
      priority: row.priority,
      referenceBehavior: row.referenceBehavior,
      historicalAcceptance: row.acceptance,
      acceptance: pendingAcceptance(),
      detailedContractState: 'pending-detailed-contract',
      provenance: {
        originalFeatureMatrixFile: originalMatrixFile,
        sourceFile: baselineFile,
        inventoryFile: row.id.startsWith('IDEA-') ? ideaInventoryFile : dgInventoryFile,
        officialUrl: inventory?.officialReference?.indexedUrl
          ?? inventory?.officialReference?.url
          ?? row.referenceSource?.url ?? null,
      },
      historicalEvidence: {
        originalInstalledGateResults: inventory?.originalObservation?.checkpointResults ?? null,
        originalInstalledObservation: inventory?.originalObservation?.interaction ?? 'not-assessed',
        rocketbrainHistoricalSourceStatus: inventory?.rocketbrain?.historicalStatus ?? row.currentHistoricalStatus ?? null,
        rocketbrainDirectParityAssessment: inventory?.rocketbrain?.directParityAssessment ?? 'not-verified',
      },
      currentVerification: currentVerification(),
    };
  });

  const supplemental = baseline.supplementalRequirements.map((row) => ({
    id: row.id,
    unit: 'existing-supplemental-workflow-group',
    product: row.product,
    title: row.feature,
    priority: row.priority,
    relatedBaselineFeatureIds: row.relatedHistoricalRows ?? [],
    requirement: row.requirement,
    acceptance: pendingAcceptance(),
    detailedContractState: 'pending-detailed-contract',
    provenance: { sourceFile: baselineFile, officialUrls: row.referenceSources ?? {} },
    historicalEvidence: {
      referenceDirectInteractionObservation: row.directReferenceInteractionObservation ?? 'not-assessed',
      rocketbrainStaticProgress: row.currentSourceProgress ?? null,
    },
    currentVerification: currentVerification(),
  }));

  const aliases = [];
  for (const group of ideaCandidates.deduplication.variantGroups) {
    for (const id of group.members) aliases.push({
      id,
      canonicalWorkflowId: group.priorRequirement,
      relation: 'variant-of-existing-workflow',
      grouping: group.group,
      provenance: [ideaCandidateFile, acceptanceById.get(id)?.sourceFile],
    });
  }
  for (const id of ideaCandidates.deduplication.acceptanceGatesNotIndependentFlows) {
    aliases.push({
      id,
      canonicalWorkflowId: 'IDEA-WF-IMPORT-001',
      relation: 'acceptance-gate-of-existing-workflow',
      grouping: 'import-acceptance-gate',
      provenance: [ideaCandidateFile, acceptanceById.get(id)?.sourceFile],
    });
  }
  const aliasIds = new Set(aliases.map((alias) => alias.id));
  const independentIdea = ideaCandidates.candidates
    .filter((candidate) => !aliasIds.has(candidate.id))
    .map((candidate) => {
      const acceptance = acceptanceById.get(candidate.id);
      return {
        id: candidate.id,
        unit: 'new-workflow-group',
        product: 'IntelliJ IDEA',
        title: candidate.workflow,
        priority: candidate.priority,
        relatedBaselineFeatureIds: candidate.relatedRows ?? [],
        acceptance: acceptance?.acceptance ?? null,
        provenance: {
          sourceFile: ideaCandidateFile,
          acceptanceFile: acceptance?.sourceFile ?? null,
          officialEvidence: acceptance?.officialEvidence ?? candidate.officialUrls,
        },
        sourceRecordedVerification: acceptance?.verification?.originalInstalledCheckpoints ?? null,
        currentVerification: currentVerification(),
      };
    });
  const independentDg = dgCandidates.newIndependentCandidates.map((candidate) => ({
    id: candidate.id,
    unit: 'new-workflow-group',
    product: 'DataGrip',
    title: candidate.title,
    priority: candidate.priority,
    surface: candidate.surface ?? null,
    acceptance: candidate.acceptanceCheckpoints,
    provenance: {
      sourceFile: dgCandidateFile,
      officialUrls: candidate.sourceUrls,
      officialBodyConfirmed: candidate.officialBodyConfirmed,
    },
    sourceRecordedVerification: candidate.acceptanceEvidence ?? null,
    currentVerification: currentVerification(),
  }));

  const screens = screenContracts();
  const primaryProviders = new Set(['MySQL', 'MariaDB']);
  const stages = ['connection', 'explorer', 'query', 'grid'];
  const providerCells = dgInventory.vendorCoverage.map((vendor) => ({
    provider: vendor.name,
    officialSupportTier: vendor.supportTier,
    documentedCapabilityLimits: vendor.documentedCapabilityLimits ?? [],
    officialUrl: vendor.reference,
    stages: Object.fromEntries(stages.map((stage) => [stage, {
      referenceApplicability: stage === 'connection' || primaryProviders.has(vendor.name)
        ? 'documented-applicable' : 'undetermined',
      applicabilityBasis: stage === 'connection'
        ? 'listed-in-2026.3-data-sources-and-drivers'
        : primaryProviders.has(vendor.name)
          ? '2026.3-provider-and-baseline-workflow-docs'
          : 'support-tier-alone-does-not-establish-stage-contract',
      referenceInstalled: 'not-observed',
      rocketbrainInstalled: 'not-observed',
      pairedSameConditions: 'not-observed',
    }])),
  }));
  const appliedProviderObservationRecords = applyProviderObservationOverlay(providerCells, stages);
  const allRequirementUnits = [...baselineFeatures, ...supplemental, ...independentIdea,
    ...independentDg, ...screens];
  const appliedObservationRecords = applyObservationOverlay(allRequirementUnits);
  const observedGates = (channel) => allRequirementUnits.reduce((total, entry) => total +
    gateKeys.filter((key) => entry.currentVerification[channel][key] === 'observed').length, 0);
  const historicalReferenceObservedGates = baselineFeatures.reduce((total, entry) => total +
    Object.values(entry.historicalEvidence.originalInstalledGateResults ?? {})
      .filter((state) => state === 'observed').length, 0);

  return {
    schemaVersion: 1,
    asOf: '2026-12-02',
    purpose: 'Deduplicated requirements census and observation gates; not a parity or completion score.',
    gateKeys,
    observationRule: 'Current installed/reference workflow gates default to not-observed. Historical source and partial UI observations are retained separately and cannot satisfy paired same-condition verification.',
    sourceFiles: [originalMatrixFile, baselineFile, ideaInventoryFile, dgInventoryFile, ideaCandidateFile,
      ...ideaAcceptanceFiles, dgCandidateFile, ...screenFiles, observationFile],
    counts: {
      baselineFeatureRows: baselineFeatures.length,
      existingSupplementalWorkflowGroups: supplemental.length,
      independentIdeaNewWorkflowGroups: independentIdea.length,
      independentDataGripNewWorkflowGroups: independentDg.length,
      totalDistinctWorkflowGroups: supplemental.length + independentIdea.length + independentDg.length,
      mergedIdeaCandidateAliasRecords: aliases.length,
      p0ScreenAcceptanceOverlays: screens.length,
      p0ScreenGateContracts: screens.length * gateKeys.length,
      heterogeneousRequirementUnits: allRequirementUnits.length,
      baselineDetailedContractsPending: baselineFeatures.filter((row) => row.detailedContractState === 'pending-detailed-contract').length,
      supplementalDetailedContractsPending: supplemental.filter((row) => row.detailedContractState === 'pending-detailed-contract').length,
      historicalReferenceObservedGateCells: historicalReferenceObservedGates,
      appliedObservationRecords,
      appliedProviderObservationRecords,
      currentReferenceObservedGateCells: observedGates('referenceInstalled'),
      currentRocketbrainObservedGateCells: observedGates('rocketbrainInstalled'),
      currentPairedObservedGateCells: observedGates('pairedSameConditions'),
      providers: providerCells.length,
      providerStages: stages.length,
      providerApplicabilityCells: providerCells.length * stages.length,
      providerDocumentedApplicableCells: providerCells.reduce((sum, provider) => sum +
        Object.values(provider.stages).filter((cell) => cell.referenceApplicability === 'documented-applicable').length, 0),
    },
    baselineFeatures,
    workflowGroups: [...supplemental, ...independentIdea, ...independentDg],
    mergedAliases: aliases,
    p0ScreenContracts: screens,
    providerApplicability: {
      stages,
      interpretation: 'Connection is documented for all listed providers. Explorer/query/grid are documented for MySQL and MariaDB. Other stage applicability is undetermined pending provider-specific source and installed observation; support tier is not a stage guarantee.',
      providers: providerCells,
    },
  };
}

// Keep the public ledger readable and below the publication size limit. A single
// string means all seven gates in all three channels are not yet observed.
export function serializeRequirementsLedger(ledger) {
  return `${JSON.stringify(ledger, (key, value) => {
    if (key !== 'currentVerification' || !value || typeof value !== 'object') return value;
    const channels = ['referenceInstalled', 'rocketbrainInstalled', 'pairedSameConditions'];
    return channels.every((channel) => gateKeys.every((gate) =>
      value[channel]?.[gate] === 'not-observed')) ? 'not-observed' : value;
  }, 2)}\n`;
}

export function expandRequirementsLedger(ledger) {
  const rows = [...ledger.baselineFeatures, ...ledger.workflowGroups, ...ledger.p0ScreenContracts];
  for (const row of rows) {
    if (row.currentVerification === 'not-observed') row.currentVerification = currentVerification();
  }
  return ledger;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ledger = buildRequirementsLedger();
  const serialized = serializeRequirementsLedger(ledger);
  const target = path.join(root, output);
  if (process.argv.includes('--check')) {
    if (fs.readFileSync(target, 'utf8') !== serialized) {
      console.error(`${output} is stale; regenerate with node scripts/build-requirements-coverage-ledger.mjs`);
      process.exitCode = 1;
    }
  } else {
    fs.writeFileSync(target, serialized);
    console.log(`Wrote ${output}: ${JSON.stringify(ledger.counts)}`);
  }
}
