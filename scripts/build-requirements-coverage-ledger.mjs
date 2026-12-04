import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = 'docs/requirements-coverage-ledger-20261202.json';
const shardBase = 'requirements-coverage-ledger-20261202-';
const shardSections = ['baselineFeatures', 'workflowGroups', 'mergedAliases',
  'p0ScreenContracts', 'providerConnectionContracts', 'providerApplicability'];
const shardTargetBytes = 512 * 1024;
const publicationFileLimit = 1024 * 1024;
const observationFile = 'docs/requirements-observations-20261202.json';
const discoveryFile = 'docs/workflow-discoveries-068.json';
const importReplacementIds = [
  'IDEA-WF-LOCAL-OPEN-001',
  'IDEA-WF-MODEL-IMPORT-001',
  'IDEA-WF-SOURCE-IMPORT-001',
  'IDEA-WF-NEW-PROJECT-001',
  'IDEA-WF-VCS-CLONE-001',
];
const importAliasTargets = {
  'IDEA-OFFICIAL-GAP-024': 'IDEA-WF-LOCAL-OPEN-001',
  'IDEA-OFFICIAL-GAP-027': 'IDEA-WF-LOCAL-OPEN-001',
  'IDEA-OFFICIAL-GAP-025': 'IDEA-WF-SOURCE-IMPORT-001',
  'IDEA-OFFICIAL-GAP-026': 'IDEA-WF-MODEL-IMPORT-001',
  'IDEA-OFFICIAL-GAP-031': 'IDEA-WF-VCS-CLONE-001',
  'IDEA-OFFICIAL-GAP-033': 'IDEA-WF-NEW-PROJECT-001',
};
const providerStageEvidenceFile = 'docs/datagrip-provider-stage-evidence-20261202.json';
const providerArticleScanFile = 'docs/datagrip-provider-article-scan-20261203.json';
const providerConnectionSourceFile = 'docs/datagrip-provider-connection-contracts-20261203.json';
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
  'docs/p0-screen-contracts-round6-20261203.md',
  'docs/p0-screen-contracts-round7-20261203.md',
  'docs/p0-screen-contracts-round8-20261203.md',
  'docs/p0-screen-contracts-round9-20261204.md',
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
  ['IDEA-001', 'IDEA-002', 'IDEA-042', 'IDEA-069', 'IDEA-070', 'IDEA-071', 'IDEA-118'],
  ['IDEA-001', 'IDEA-042', 'IDEA-051', 'IDEA-069', 'IDEA-070'],
  ['IDEA-118'],
  ['IDEA-001', 'IDEA-090', 'IDEA-118'],
  ['DG-001', 'DG-002', 'DG-004', 'DG-005', 'DG-007', 'DG-012', 'DG-015'],
  ['IDEA-001', 'IDEA-112'],
  ['DG-094', 'DG-095'],
  ['DG-094', 'DG-095'],
  ['DG-088', 'DG-094', 'DG-095'],
  ['IDEA-069', 'IDEA-070', 'IDEA-073'],
  ['IDEA-003'],
  ['DG-038', 'DG-061'],
  ['IDEA-084', 'IDEA-085'],
  ['IDEA-002', 'IDEA-090'],
  ['IDEA-015', 'IDEA-071'],
  ['IDEA-001', 'IDEA-073', 'IDEA-074', 'IDEA-105'],
  ['IDEA-001', 'IDEA-112'],
  ['IDEA-090'],
  ['IDEA-001'],
  ['IDEA-013'],
  ['IDEA-015', 'IDEA-071'],
];
// A link names a related entry or result, never proof that the whole workflow is covered.
const screenWorkflowLinks = {
  1: ['IDEA-WF-LOCAL-OPEN-001'],
  12: ['IDEA-WF-LOCAL-OPEN-001', 'IDEA-WF-MODEL-IMPORT-001'],
  14: ['DG-WF-DATASOURCES-001'],
  23: ['IDEA-WF-SOURCE-IMPORT-001'],
  26: ['IDEA-WF-LOCAL-OPEN-001', 'IDEA-WF-MODEL-IMPORT-001', 'IDEA-WF-SOURCE-IMPORT-001'],
  27: ['IDEA-WF-NEW-PROJECT-001'],
  28: ['IDEA-WF-LOCAL-OPEN-001', 'IDEA-WF-MODEL-IMPORT-001',
    'IDEA-WF-SOURCE-IMPORT-001', 'IDEA-WF-VCS-CLONE-001'],
  29: ['IDEA-WF-VCS-CLONE-001'],
  30: ['DG-WF-DATASOURCES-001', 'DG-WF-DATA-SOURCE-TEMPLATES-001',
    'DG-WF-DRIVER-LIBRARIES-001'],
  31: ['BOTH-WF-FIRST-RUN-001'],
  32: ['BOTH-WF-FIRST-RUN-001'],
  33: ['DG-WF-PROJECT-001'],
  34: ['DG-WF-VCS-CLONE-001'],
  35: ['IDEA-OFFICIAL-GAP-101'],
  36: ['BOTH-WF-FIND-REPLACE-001'],
  37: ['BOTH-WF-FIND-REPLACE-001'],
  38: ['IDEA-OFFICIAL-GAP-001'],
  39: ['IDEA-OFFICIAL-GAP-002'],
  40: ['IDEA-OFFICIAL-GAP-003'],
  41: ['IDEA-OFFICIAL-GAP-020'],
  42: ['IDEA-OFFICIAL-GAP-059'],
  43: ['IDEA-OFFICIAL-GAP-088'],
  44: ['IDEA-OFFICIAL-GAP-119'],
  45: ['IDEA-OFFICIAL-GAP-130'],
  46: ['IDEA-WF-DECLARATION-NAVIGATION-001'],
};

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8'));
}

function loadDetailedContracts(rows) {
  const files = fs.readdirSync(path.join(root, 'docs'))
    .filter((name) => /^[a-z-]+-baseline-detailed-contracts-20261202\.json$/.test(name))
    .map((name) => `docs/${name}`).sort();
  const byId = new Map();
  const known = new Map(rows.map((row) => [row.id, row]));
  for (const sourceFile of files) {
    const source = readJson(sourceFile);
    if (source.schemaVersion !== 1 || !Array.isArray(source.contracts)
      || typeof source.product !== 'string') {
      throw new Error(`${sourceFile}: expected schemaVersion 1, product and contracts array`);
    }
    for (const contract of source.contracts) {
      const original = known.get(contract.id);
      if (!original || original.product !== source.product) {
        throw new Error(`${sourceFile}: unknown or wrong-product requirement ${contract.id}`);
      }
      if (byId.has(contract.id)) throw new Error(`Duplicate detailed contract: ${contract.id}`);
      const allowedProducts = source.product === 'IntelliJ IDEA and DataGrip'
        ? ['idea', 'datagrip'] : [source.product === 'DataGrip' ? 'datagrip' : 'idea'];
      if (!Array.isArray(contract.officialUrls) || !contract.officialUrls.length
        || !contract.officialUrls.every((url) => {
          try {
            const parsed = new URL(url);
            return parsed.protocol === 'https:' && parsed.hostname === 'www.jetbrains.com'
              && allowedProducts.some((product) =>
                parsed.pathname.startsWith(`/help/${product}/2026.3/`));
          } catch { return false; }
        })) throw new Error(`${sourceFile}: invalid official URLs for ${contract.id}`);
      if (allowedProducts.length === 2 && !allowedProducts.every((product) =>
        contract.officialUrls.some((url) => new URL(url).pathname.startsWith(`/help/${product}/2026.3/`)))) {
        throw new Error(`${sourceFile}: ${contract.id} needs both products' official URLs`);
      }
      if (!contract.acceptance || !gateKeys.every((key) =>
        typeof contract.acceptance[key] === 'string' && contract.acceptance[key].trim()
          && contract.acceptance[key] !== 'pending-detailed-contract')
        || Object.keys(contract.acceptance).length !== gateKeys.length) {
        throw new Error(`${sourceFile}: ${contract.id} needs all seven detailed acceptance gates`);
      }
      byId.set(contract.id, { ...contract, sourceFile });
    }
  }
  return { files, byId };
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

function applyObservationOverlay(entries, records) {
  const overlay = readJson(observationFile);
  if (overlay.schemaVersion !== 1 || !Array.isArray(overlay.observations)) {
    throw new Error(`${observationFile}: expected schemaVersion 1 and observations array`);
  }
  const observations = records ?? overlay.observations;
  if (!Array.isArray(observations)) throw new Error(`${observationFile}: expected observation records array`);
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const seen = new Set();
  for (const observation of observations) {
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
  return observations.length;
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

function providerConnectionContracts(vendors, articleRecords) {
  const source = readJson(providerConnectionSourceFile);
  if (source.schemaVersion !== 1 || !Array.isArray(source.contracts)
    || source.contracts.length !== vendors.length || source.contracts.length !== 51
    || source.proposalFile !== 'docs/datagrip-provider-specific-census-proposal-20261203.md'
    || source.inventoryFile !== 'docs/datagrip-functional-inventory-20261202.json') {
    throw new Error(`${providerConnectionSourceFile}: invalid provider contract source`);
  }
  const officialUrl = (value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'https:' && parsed.hostname === 'www.jetbrains.com'
        && parsed.pathname.startsWith('/help/datagrip/2026.3/')
        && !parsed.search && !parsed.hash && !parsed.username && !parsed.password;
    } catch { return false; }
  };
  if (![source.commonDialogOfficialUrl, source.basicSupportOfficialUrl].every(officialUrl)) {
    throw new Error(`${providerConnectionSourceFile}: common official URLs are invalid`);
  }
  const dedicated = new Map(articleRecords.map((row) => [row.provider, row.officialUrl]));
  const rows = source.contracts.map((contract, index) => {
    const vendor = vendors[index];
    const id = `DG-PROV-CONNECT-${String(index + 1).padStart(3, '0')}`;
    const expectedArticle = vendor.supportTier === 'basic'
      ? source.basicSupportOfficialUrl : dedicated.get(vendor.name);
    if (contract.id !== id || contract.provider !== vendor.name
      || contract.supportTier !== vendor.supportTier
      || contract.referenceArticle !== expectedArticle || !officialUrl(contract.referenceArticle)
      || !['P0', 'P1', 'P2'].includes(contract.priority)
      || !Array.isArray(contract.additionalOfficialUrls)
      || !contract.additionalOfficialUrls.every(officialUrl)
      || !Array.isArray(contract.documentedVariantKeys)
      || new Set(contract.documentedVariantKeys).size !== contract.documentedVariantKeys.length
      || !contract.documentedVariantKeys.every((key) => /^[a-z0-9][a-z0-9-]*$/.test(key))
      || !Array.isArray(contract.unresolvedProviderDetails)
      || !contract.unresolvedProviderDetails.length
      || !contract.unresolvedProviderDetails.every((detail) => typeof detail === 'string' && detail.trim())
      || !contract.gates || JSON.stringify(Object.keys(contract.gates)) !== JSON.stringify(gateKeys)) {
      throw new Error(`${providerConnectionSourceFile}: invalid or mismatched ${id}`);
    }
    const basic = vendor.supportTier === 'basic';
    if (basic && (contract.documentedVariantKeys.length
      || contract.documentationScope !== 'basic-generic-procedure-only'
      || !contract.unresolvedProviderDetails.includes('provider-default-fields'))
      || !basic && !['provider-article-entry-only',
        'provider-article-with-selected-branch-seeds'].includes(contract.documentationScope)) {
      throw new Error(`${providerConnectionSourceFile}: ${id} overstates its documentation`);
    }
    const hasDetailedSource = !basic;
    const detail = contract.officialDocumentedConnectionDetails;
    if (hasDetailedSource !== Boolean(detail)) {
      throw new Error(`${providerConnectionSourceFile}: ${id} has unexpected detailed source`);
    }
    const hasBasicProcedure = basic;
    const basicProcedure = contract.officialDocumentedBasicProcedure;
    if (hasBasicProcedure !== Boolean(basicProcedure)
      || hasBasicProcedure && (!basic
        || contract.documentationScope !== 'basic-generic-procedure-only'
        || detail
        || basicProcedure.evidenceKind !== 'official-2026.3-basic-generic-procedure'
        || basicProcedure.sourceArticle !== contract.referenceArticle
        || !/^[\da-f]{64}$/.test(basicProcedure.sourceArticleHtmlSha256)
        || !Array.isArray(basicProcedure.genericEntryRoutes)
        || basicProcedure.genericEntryRoutes.length !== 3
        || !Array.isArray(basicProcedure.genericDriverPreparation)
        || basicProcedure.genericDriverPreparation.length !== 3
        || !Array.isArray(basicProcedure.providerSpecificUnknowns)
        || basicProcedure.providerSpecificUnknowns.length < 5
        || basicProcedure.documentedGenericAcceptanceQuestions?.length !== 5
        || !basicProcedure.documentedGenericAcceptanceQuestions.every((question) =>
          question.installedOriginalResult === 'not-observed'
          && question.installedRocketbrainResult === 'not-compared'
          && question.documented?.evidenceLimit?.includes('provider-specific UI and result unknown')))) {
      throw new Error(`${providerConnectionSourceFile}: ${id} overstates the Basic Support procedure`);
    }
    if (detail) {
      const connectionKeys = detail.connectionTypes?.map((type) => type.key);
      const authenticationKeys = Object.keys(detail.authenticationByConnectionType ?? {});
      if (detail.evidenceKind !== 'official-2026.3-documentation'
        || !Array.isArray(detail.entryRoutes) || detail.entryRoutes.length !== 3
        || !Array.isArray(detail.dialogTabs) || detail.dialogTabs.length !== 5
        || !Array.isArray(detail.driverPreparation) || !detail.driverPreparation.length
        || detail.defaultPort !== null
          && (!Number.isInteger(detail.defaultPort) || detail.defaultPort <= 0)
        || !Array.isArray(connectionKeys) || !connectionKeys.length
        || new Set(connectionKeys).size !== connectionKeys.length
        || JSON.stringify(authenticationKeys) !== JSON.stringify(connectionKeys)
        || !authenticationKeys.every((key) => Array.isArray(detail.authenticationByConnectionType[key]))
        || !['DG-PROV-CONNECT-011', 'DG-PROV-CONNECT-027'].includes(id)
          && !authenticationKeys.every((key) => detail.authenticationByConnectionType[key].length)
        || ['DG-PROV-CONNECT-011', 'DG-PROV-CONNECT-027'].includes(id)
          && (!authenticationKeys.every((key) => detail.authenticationByConnectionType[key].length === 0)
            || !detail.authenticationEvidence)
        || !Array.isArray(detail.unresolvedForInstalledComparison)
        || !detail.unresolvedForInstalledComparison.length
        || JSON.stringify(detail.unresolvedForInstalledComparison)
          !== JSON.stringify(contract.unresolvedProviderDetails)
        || !Array.isArray(detail.commonSources) || !detail.commonSources.every(officialUrl)
        || !detail.commonSources.every((url) => contract.additionalOfficialUrls.includes(url)
          || url === source.commonDialogOfficialUrl)) {
        throw new Error(`${providerConnectionSourceFile}: ${id} has incomplete documented branches`);
      }
    }
    for (const [gate, value] of Object.entries(contract.gates)) {
      if (typeof value.requirement !== 'string' || !value.requirement.trim()
        || !value.requirement.includes(contract.provider)
        || typeof value.documentationState !== 'string'
        || !value.documentationState.trim()
        || gate !== 'entryPoint' && !value.documentationState.endsWith('-pending')) {
        throw new Error(`${providerConnectionSourceFile}: ${id}/${gate} lacks a bounded acceptance`);
      }
    }
    const urls = [...new Set([contract.referenceArticle, source.commonDialogOfficialUrl,
      ...contract.additionalOfficialUrls])];
    return {
      ...contract,
      unit: 'provider-connection-acceptance',
      provenance: {
        sourceFile: providerConnectionSourceFile,
        generatorFile: 'scripts/generate-provider-connection-source.mjs',
        proposalFile: source.proposalFile,
        officialUrls: urls,
        documentationLevel: contract.documentationScope,
      },
      currentVerification: currentVerification(),
    };
  });
  if (JSON.stringify(rows.map((row) => row.provider))
    !== JSON.stringify(vendors.map((row) => row.name))) {
    throw new Error(`${providerConnectionSourceFile}: provider order changed`);
  }
  return rows;
}

function screenContracts() {
  const result = [];
  for (const sourceFile of screenFiles) {
    const text = fs.readFileSync(path.join(root, sourceFile), 'utf8');
    const headings = [...text.matchAll(/^## ([1-9])\. (.+)$/gm)];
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
      const rocketbrainStaticPaths = unique([...section.matchAll(/\b(?:src|desktop)\/[A-Za-z0-9._/-]+/g)]
        .map((match) => match[0]));
      result.push({
        id: `P0-SCREEN-${String(number).padStart(3, '0')}`,
        unit: 'acceptance-overlay',
        product: heading[2].startsWith('DataGrip') ? 'DataGrip' : 'IntelliJ IDEA',
        title: heading[2],
        priority: 'P0',
        relatedBaselineFeatureIds: screenBaselineLinks[number - 1],
        relatedWorkflowGroupIds: screenWorkflowLinks[number] ?? [],
        acceptance,
        provenance: {
          sourceFile,
          sourceHeading: heading[0],
          officialUrls: unique([...section.matchAll(/\]\((https:\/\/(?:www\.jetbrains\.com\/help|support\.jetbrains\.com\/hc)\/[^)]+)\)/g)]
            .map((match) => match[1])),
          rocketbrainStaticPaths,
          evidenceKinds: ['D: official documentation',
            ...(rocketbrainStaticPaths.length ? ['S: Rocketbrain static source'] : [])],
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
  const discoverySource = readJson(discoveryFile);
  if (discoverySource.schemaVersion !== 1 || !Array.isArray(discoverySource.items)
    || discoverySource.items.length !== 3) {
    throw new Error(`${discoveryFile}: expected three audited workflow candidates`);
  }
  const supersession = baseline.supersededRequirements?.[0];
  if (baseline.supersededRequirements?.length !== 1
    || supersession.id !== 'IDEA-WF-IMPORT-001' || supersession.counted !== false
    || JSON.stringify(supersession.replacedBy) !== JSON.stringify(importReplacementIds)
    || !importReplacementIds.every((id) => baseline.supplementalRequirements.some((row) => row.id === id))
    || baseline.supplementalRequirements.some((row) => row.id === supersession.id)) {
    throw new Error(`${baselineFile}: import umbrella must be replaced by five counted child workflows`);
  }
  const detailedContracts = loadDetailedContracts([...baseline.rows, ...baseline.supplementalRequirements]);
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
    const detail = detailedContracts.byId.get(row.id);
    return {
      id: row.id,
      unit: 'baseline-feature',
      product: row.product,
      category: row.category,
      title: row.feature,
      priority: row.priority,
      referenceBehavior: row.referenceBehavior,
      historicalAcceptance: row.acceptance,
      acceptance: detail?.acceptance ?? pendingAcceptance(),
      detailedContractState: detail
        ? 'documented-acceptance-pending-installed-comparison' : 'pending-detailed-contract',
      provenance: {
        originalFeatureMatrixFile: originalMatrixFile,
        sourceFile: baselineFile,
        inventoryFile: row.id.startsWith('IDEA-') ? ideaInventoryFile : dgInventoryFile,
        officialUrl: inventory?.officialReference?.indexedUrl
          ?? inventory?.officialReference?.url
          ?? row.referenceSource?.url ?? null,
        detailedContractFile: detail?.sourceFile ?? null,
        detailedContractOfficialUrls: detail?.officialUrls ?? [],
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
    acceptance: detailedContracts.byId.get(row.id)?.acceptance ?? pendingAcceptance(),
    detailedContractState: detailedContracts.byId.has(row.id)
      ? 'documented-acceptance-pending-installed-comparison' : 'pending-detailed-contract',
    provenance: {
      sourceFile: baselineFile,
      officialUrls: row.referenceSources ?? {},
      detailedContractFile: detailedContracts.byId.get(row.id)?.sourceFile ?? null,
      detailedContractOfficialUrls: detailedContracts.byId.get(row.id)?.officialUrls ?? [],
    },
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
      canonicalWorkflowId: importAliasTargets[id] ?? group.priorRequirement,
      relation: 'variant-of-existing-workflow',
      grouping: id === 'IDEA-OFFICIAL-GAP-025' ? 'existing-source-wizard'
        : id === 'IDEA-OFFICIAL-GAP-026' ? 'external-model-eclipse' : group.group,
      ...(id === 'IDEA-OFFICIAL-GAP-025' ? {
        appliesToWorkflowIds: ['IDEA-WF-SOURCE-IMPORT-001', 'IDEA-WF-MODEL-IMPORT-001'],
      } : {}),
      provenance: [ideaCandidateFile, acceptanceById.get(id)?.sourceFile],
    });
  }
  for (const id of ideaCandidates.deduplication.acceptanceGatesNotIndependentFlows) {
    aliases.push({
      id,
      canonicalWorkflowId: 'IDEA-WF-LOCAL-OPEN-001',
      relation: 'acceptance-gate-of-existing-workflow',
      grouping: 'import-acceptance-gate',
      appliesToWorkflowIds: [...importReplacementIds, 'IDEA-WF-PROJECT-ANALYSIS-001'],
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
  const discoveries = discoverySource.items.map((row) => {
    if (!row.id || !['IntelliJ IDEA', 'DataGrip'].includes(row.product)
      || !['P0', 'P1', 'P2'].includes(row.priority)
      || !Array.isArray(row.officialUrls) || !row.officialUrls.length
      || !row.officialUrls.every((url) => url.startsWith('https://www.jetbrains.com/help/'))
      || !row.acceptance || gateKeys.some((key) =>
        typeof row.acceptance[key] !== 'string' || !row.acceptance[key].trim())) {
      throw new Error(`${discoveryFile}: invalid workflow ${row.id}`);
    }
    return {
      id: row.id,
      unit: 'new-workflow-group',
      product: row.product,
      title: row.title,
      priority: row.priority,
      relatedBaselineFeatureIds: row.relatedBaselineFeatureIds,
      acceptance: row.acceptance,
      provenance: { sourceFile: discoveryFile, officialUrls: row.officialUrls },
      sourceRecordedVerification: {
        kind: 'official-documentation-question-only',
        originalUI: 'not-observed',
        rocketbrainInstalledParity: 'not-verified',
      },
      currentVerification: currentVerification(),
    };
  });
  const discoveryIds = new Set(discoveries.map((row) => row.id));
  if (discoveryIds.size !== discoveries.length
    || discoveries.some((row) => [...supplemental, ...independentIdea, ...independentDg]
      .some((existing) => existing.id === row.id))) {
    throw new Error(`${discoveryFile}: duplicate workflow ID`);
  }

  const screens = screenContracts();
  const primaryProviders = new Set(['MySQL', 'MariaDB']);
  const stages = ['connection', 'explorer', 'query', 'grid'];
  const stageEvidence = readJson(providerStageEvidenceFile);
  if (stageEvidence.schemaVersion !== 1 || !Array.isArray(stageEvidence.evidence)) {
    throw new Error(`${providerStageEvidenceFile}: expected schemaVersion 1 and evidence array`);
  }
  const vendorNames = new Set(dgInventory.vendorCoverage.map((vendor) => vendor.name));
  const evidenceByStage = new Map();
  for (const evidence of stageEvidence.evidence) {
    if (!stages.slice(1).includes(evidence.stage) || !Array.isArray(evidence.providers)
      || !evidence.providers.length || typeof evidence.claim !== 'string' || !evidence.claim.trim()
      || !evidence.officialUrl?.startsWith('https://www.jetbrains.com/help/datagrip/2026.3/')) {
      throw new Error(`${providerStageEvidenceFile}: invalid direct official stage evidence`);
    }
    for (const provider of evidence.providers) {
      if (!vendorNames.has(provider)) throw new Error(`Unknown DataGrip provider stage evidence: ${provider}`);
      const key = `${provider}/${evidence.stage}`;
      if (evidenceByStage.has(key)) throw new Error(`Duplicate DataGrip provider stage evidence: ${key}`);
      evidenceByStage.set(key, { officialUrl: evidence.officialUrl, claim: evidence.claim });
    }
  }
  const articleScan = readJson(providerArticleScanFile);
  if (articleScan.schemaVersion !== 1 || !Array.isArray(articleScan.records)
    || articleScan.records.length !== 29) {
    throw new Error(`${providerArticleScanFile}: expected 29 dedicated provider articles`);
  }
  for (const article of articleScan.records) {
    if (!vendorNames.has(article.provider)
      || !article.officialUrl?.startsWith('https://www.jetbrains.com/help/datagrip/2026.3/')
      || article.explorer !== true || article.query !== true
      || !['view-only', 'edit-mentioned'].includes(article.grid)) {
      throw new Error(`${providerArticleScanFile}: invalid provider stage record`);
    }
    const claims = {
      explorer: 'The provider article directs users to find the new source in Database Explorer.',
      query: 'The provider article directs users to open its default query console with F4 to write and run queries.',
      grid: article.grid === 'view-only'
        ? 'The provider article directs users to open the Data editor and viewer by double-clicking an object to view data; editing is not established by this article.'
        : 'The provider article describes opening the Data editor and viewer by double-clicking an object to view and edit data; object-level write support is not established.',
    };
    for (const [stage, claim] of Object.entries(claims)) {
      const key = `${article.provider}/${stage}`;
      if (!evidenceByStage.has(key)) {
        evidenceByStage.set(key, { officialUrl: article.officialUrl, claim });
      }
    }
  }
  const providerCells = dgInventory.vendorCoverage.map((vendor) => ({
    provider: vendor.name,
    officialSupportTier: vendor.supportTier,
    documentedCapabilityLimits: vendor.documentedCapabilityLimits ?? [],
    officialUrl: vendor.reference,
    stages: Object.fromEntries(stages.map((stage) => [stage, {
      referenceApplicability: stage === 'connection' || primaryProviders.has(vendor.name)
        || evidenceByStage.has(`${vendor.name}/${stage}`)
        ? 'documented-applicable' : 'undetermined',
      applicabilityBasis: stage === 'connection'
        ? 'listed-in-2026.3-data-sources-and-drivers'
        : evidenceByStage.has(`${vendor.name}/${stage}`)
          ? 'direct-2026.3-provider-stage-article'
          : primaryProviders.has(vendor.name)
          ? '2026.3-provider-and-baseline-workflow-docs'
          : 'support-tier-alone-does-not-establish-stage-contract',
      ...(evidenceByStage.has(`${vendor.name}/${stage}`)
        ? { directOfficialEvidence: evidenceByStage.get(`${vendor.name}/${stage}`) } : {}),
      referenceInstalled: 'not-observed',
      rocketbrainInstalled: 'not-observed',
      pairedSameConditions: 'not-observed',
    }])),
  }));
  const appliedProviderObservationRecords = applyProviderObservationOverlay(providerCells, stages);
  const connectionContracts = providerConnectionContracts(dgInventory.vendorCoverage,
    articleScan.records);
  const providerConnectionObservations = readJson(observationFile).providerConnectionObservations;
  if (!Array.isArray(providerConnectionObservations)) {
    throw new Error(`${observationFile}: expected providerConnectionObservations array`);
  }
  const appliedProviderConnectionObservationRecords = applyObservationOverlay(
    connectionContracts, providerConnectionObservations);
  const allRequirementUnits = [...baselineFeatures, ...supplemental, ...independentIdea,
    ...independentDg, ...discoveries, ...screens];
  const p0Workflows = [...supplemental, ...independentIdea, ...independentDg, ...discoveries]
    .filter((row) => row.priority === 'P0');
  const workflowsLinkedToSelectedScreens = new Set(screens
    .flatMap((screen) => screen.relatedWorkflowGroupIds));
  const appliedObservationRecords = applyObservationOverlay(allRequirementUnits);
  const observedGates = (channel) => allRequirementUnits.reduce((total, entry) => total +
    gateKeys.filter((key) => entry.currentVerification[channel][key] === 'observed').length, 0);
  const historicalReferenceObservedGates = baselineFeatures.reduce((total, entry) => total +
    Object.values(entry.historicalEvidence.originalInstalledGateResults ?? {})
      .filter((state) => state === 'observed').length, 0);

  return {
    schemaVersion: 1,
    asOf: '2026-12-03',
    purpose: 'Deduplicated requirements census and observation gates; not a parity or completion score.',
    gateKeys,
    observationRule: 'Current installed/reference workflow gates default to not-observed. Historical source and partial UI observations are retained separately and cannot satisfy paired same-condition verification.',
    supersededWorkflowIds: baseline.supersededRequirements,
    sourceFiles: [originalMatrixFile, baselineFile, ideaInventoryFile, dgInventoryFile, ideaCandidateFile,
      ...ideaAcceptanceFiles, dgCandidateFile, discoveryFile, ...screenFiles, ...detailedContracts.files,
      providerStageEvidenceFile, providerArticleScanFile, providerConnectionSourceFile,
      'docs/datagrip-provider-specific-census-proposal-20261203.md', observationFile],
    counts: {
      baselineFeatureRows: baselineFeatures.length,
      existingSupplementalWorkflowGroups: supplemental.length,
      independentIdeaNewWorkflowGroups: independentIdea.length
        + discoveries.filter((row) => row.product === 'IntelliJ IDEA').length,
      independentDataGripNewWorkflowGroups: independentDg.length
        + discoveries.filter((row) => row.product === 'DataGrip').length,
      totalDistinctWorkflowGroups: supplemental.length + independentIdea.length
        + independentDg.length + discoveries.length,
      mergedIdeaCandidateAliasRecords: aliases.length,
      p0ScreenAcceptanceOverlays: screens.length,
      p0ScreenGateContracts: screens.length * gateKeys.length,
      p0WorkflowGroupsWithSelectedScreenContract: p0Workflows.filter((row) =>
        workflowsLinkedToSelectedScreens.has(row.id)).length,
      p0WorkflowGroupsWithoutSelectedScreenContract: p0Workflows.filter((row) =>
        !workflowsLinkedToSelectedScreens.has(row.id)).length,
      heterogeneousRequirementUnits: allRequirementUnits.length,
      baselineDetailedContractsDocumented: baselineFeatures.filter((row) =>
        row.detailedContractState === 'documented-acceptance-pending-installed-comparison').length,
      baselineDetailedContractsPending: baselineFeatures.filter((row) => row.detailedContractState === 'pending-detailed-contract').length,
      supplementalDetailedContractsDocumented: supplemental.filter((row) =>
        row.detailedContractState === 'documented-acceptance-pending-installed-comparison').length,
      supplementalDetailedContractsPending: supplemental.filter((row) => row.detailedContractState === 'pending-detailed-contract').length,
      historicalReferenceObservedGateCells: historicalReferenceObservedGates,
      appliedObservationRecords,
      appliedProviderObservationRecords,
      appliedProviderConnectionObservationRecords,
      currentReferenceObservedGateCells: observedGates('referenceInstalled'),
      currentRocketbrainObservedGateCells: observedGates('rocketbrainInstalled'),
      currentPairedObservedGateCells: observedGates('pairedSameConditions'),
      providers: providerCells.length,
      providerStages: stages.length,
      providerApplicabilityCells: providerCells.length * stages.length,
      providerDirectEvidenceCells: evidenceByStage.size,
      providerDocumentedApplicableCells: providerCells.reduce((sum, provider) => sum +
        Object.values(provider.stages).filter((cell) => cell.referenceApplicability === 'documented-applicable').length, 0),
      providerConnectionContracts: connectionContracts.length,
      providerConnectionGateSlots: connectionContracts.length * gateKeys.length,
      providerConnectionFullySpecifiedContracts: connectionContracts.filter((row) =>
        Object.values(row.gates).every((gate) => gate.documentationState === 'fully-specified')).length,
      providerConnectionCurrentPairedObservedGateCells: connectionContracts.reduce((total, row) =>
        total + gateKeys.filter((key) =>
          row.currentVerification.pairedSameConditions[key] === 'observed').length, 0),
    },
    baselineFeatures,
    workflowGroups: [...supplemental, ...independentIdea, ...independentDg, ...discoveries],
    mergedAliases: aliases,
    p0ScreenContracts: screens,
    providerConnectionContracts: connectionContracts,
    providerApplicability: {
      stages,
      interpretation: 'Connection is documented for all listed providers. Explorer/query/grid are documented for 29 dedicated provider articles plus the direct provider-stage evidence file. The remaining 22 providers have undetermined stage applicability; support tier is not a stage guarantee. Grid applicability can be view-only and never implies editing.',
      providers: providerCells,
    },
  };
}

// A single string means all seven gates in all three channels are not yet observed.
function serializeDocument(value) {
  return `${JSON.stringify(value, (key, entry) => {
    if (key !== 'currentVerification' || !entry || typeof entry !== 'object') return entry;
    const channels = ['referenceInstalled', 'rocketbrainInstalled', 'pairedSameConditions'];
    return channels.every((channel) => gateKeys.every((gate) =>
      entry[channel]?.[gate] === 'not-observed')) ? 'not-observed' : entry;
  }, 2)}\n`;
}

function shardName(section, index) {
  return `docs/${shardBase}${section}-${String(index + 1).padStart(4, '0')}.json`;
}

export function buildRequirementsArtifacts(ledger) {
  const files = [];
  const sections = {};
  for (const section of shardSections) {
    const provider = section === 'providerApplicability';
    const items = provider ? ledger[section].providers : ledger[section];
    if (!Array.isArray(items)) throw new Error(`${section}: expected an array to shard`);
    const descriptors = [];
    let current = [];
    let start = 0;
    const contentFor = (rows) => serializeDocument({ shardSchemaVersion: 1,
      section, start, items: rows });
    const flush = () => {
      if (!current.length) return;
      const content = contentFor(current);
      const bytes = Buffer.byteLength(content, 'utf8');
      if (bytes > publicationFileLimit) throw new Error(`${section}: one shard exceeds 1 MiB`);
      const file = shardName(section, descriptors.length);
      descriptors.push({ path: file, start, count: current.length, bytes,
        sha256: crypto.createHash('sha256').update(content).digest('hex') });
      files.push({ path: file, content });
      start += current.length;
      current = [];
    };
    for (const item of items) {
      const proposed = [...current, item];
      if (current.length && Buffer.byteLength(contentFor(proposed), 'utf8') > shardTargetBytes) {
        flush();
      }
      current.push(item);
      if (Buffer.byteLength(contentFor(current), 'utf8') > publicationFileLimit) {
        throw new Error(`${section}: a single record exceeds 1 MiB`);
      }
    }
    flush();
    sections[section] = {
      kind: provider ? 'provider-list' : 'array',
      count: items.length,
      ...(provider ? { metadata: Object.fromEntries(Object.entries(ledger[section])
        .filter(([key]) => key !== 'providers')) } : {}),
      shards: descriptors,
    };
  }
  const manifest = {
    manifestSchemaVersion: 1,
    storage: 'sharded-json',
    ledgerMetadata: Object.fromEntries(Object.entries(ledger)
      .filter(([key]) => !shardSections.includes(key))),
    sections,
  };
  const manifestContent = serializeDocument(manifest);
  if (Buffer.byteLength(manifestContent, 'utf8') > publicationFileLimit) {
    throw new Error('Requirements manifest exceeds 1 MiB');
  }
  files.push({ path: output, content: manifestContent });
  return { manifest, files };
}

export function assembleRequirementsLedger(manifest, readShard) {
  if (manifest?.manifestSchemaVersion !== 1 || manifest.storage !== 'sharded-json'
    || !manifest.ledgerMetadata || !manifest.sections
    || JSON.stringify(Object.keys(manifest.sections)) !== JSON.stringify(shardSections)) {
    throw new Error('Invalid requirements manifest');
  }
  const ledger = { ...manifest.ledgerMetadata };
  for (const section of shardSections) {
    const descriptor = manifest.sections[section];
    const provider = section === 'providerApplicability';
    if (descriptor.kind !== (provider ? 'provider-list' : 'array')
      || !Number.isInteger(descriptor.count) || descriptor.count < 0
      || !Array.isArray(descriptor.shards)) {
      throw new Error(`${section}: invalid shard descriptor`);
    }
    const items = [];
    for (const [index, shard] of descriptor.shards.entries()) {
      if (shard.path !== shardName(section, index) || shard.start !== items.length
        || !Number.isInteger(shard.count) || shard.count < 1
        || !Number.isInteger(shard.bytes) || shard.bytes > publicationFileLimit) {
        throw new Error(`${section}: invalid shard index or size`);
      }
      const content = readShard(shard.path);
      if (Buffer.byteLength(content, 'utf8') !== shard.bytes
        || crypto.createHash('sha256').update(content).digest('hex') !== shard.sha256) {
        throw new Error(`${shard.path}: shard checksum mismatch`);
      }
      const data = JSON.parse(content);
      if (data.shardSchemaVersion !== 1 || data.section !== section
        || data.start !== items.length || !Array.isArray(data.items)
        || data.items.length !== shard.count) {
        throw new Error(`${shard.path}: invalid shard contents`);
      }
      items.push(...data.items);
    }
    if (items.length !== descriptor.count) throw new Error(`${section}: missing shard records`);
    ledger[section] = provider ? { ...descriptor.metadata, providers: items } : items;
  }
  return expandRequirementsLedger(ledger);
}

export function expandRequirementsLedger(ledger) {
  const rows = [...ledger.baselineFeatures, ...ledger.workflowGroups,
    ...ledger.p0ScreenContracts, ...ledger.providerConnectionContracts];
  for (const row of rows) {
    if (row.currentVerification === 'not-observed') row.currentVerification = currentVerification();
  }
  return ledger;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const option = process.argv[2];
  if (process.argv.length > 3 || option && !['--check', '--assemble'].includes(option)) {
    throw new Error('Usage: node scripts/build-requirements-coverage-ledger.mjs [--check|--assemble]');
  }
  if (option === '--assemble') {
    const manifest = readJson(output);
    const ledger = assembleRequirementsLedger(manifest,
      (shard) => fs.readFileSync(path.join(root, shard), 'utf8'));
    process.stdout.write(`${JSON.stringify(ledger, null, 2)}\n`);
  } else {
    const ledger = buildRequirementsLedger();
    const artifacts = buildRequirementsArtifacts(ledger);
    const expected = new Set(artifacts.files.map((file) => file.path));
    const staleShards = fs.readdirSync(path.join(root, 'docs'))
      .filter((name) => new RegExp(`^${shardBase}(?:${shardSections.join('|')})-\\d{4}\\.json$`).test(name))
      .map((name) => `docs/${name}`).filter((name) => !expected.has(name));
    if (option === '--check') {
      for (const file of artifacts.files) {
        if (!fs.existsSync(path.join(root, file.path))
          || fs.readFileSync(path.join(root, file.path), 'utf8') !== file.content) {
          throw new Error(`${file.path} is stale; regenerate the requirements ledger`);
        }
      }
      if (staleShards.length) throw new Error(`Stale requirements shards: ${staleShards.join(', ')}`);
    } else {
      for (const file of artifacts.files) fs.writeFileSync(path.join(root, file.path), file.content);
      for (const file of staleShards) fs.unlinkSync(path.join(root, file));
      console.log(`Wrote ${artifacts.files.length} requirements artifacts: ${JSON.stringify(ledger.counts)}`);
    }
  }
}
