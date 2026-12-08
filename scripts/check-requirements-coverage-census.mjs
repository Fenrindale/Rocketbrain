import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { assembleRequirementsLedger, buildRequirementsArtifacts,
  buildRequirementsLedger } from './build-requirements-coverage-ledger.mjs';
import { providerConnectionSource } from './generate-provider-connection-source.mjs';
import { checkProviderMenuOverlay } from './check-datagrip-provider-menu-overlay.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const officialTopicByUrl = new Map(JSON.parse(fs.readFileSync(path.join(root,
  'docs/datagrip-official-topic-census-20261202.json'), 'utf8')).topics
  .map((topic) => [topic.url, topic]));
const officialCacheFlag = process.argv.indexOf('--official-cache');
const officialCache = officialCacheFlag < 0 ? null : process.argv[officialCacheFlag + 1];
if (officialCacheFlag >= 0 && !fs.statSync(officialCache, { throwIfNoEntry: false })?.isDirectory()) {
  throw new Error('Pass --official-cache <local official dg-pages directory>.');
}
checkProviderMenuOverlay(root);
const filename = 'docs/requirements-coverage-ledger-20261202.json';
const generated = buildRequirementsLedger();
const artifacts = buildRequirementsArtifacts(generated);
const expectedPaths = new Set(artifacts.files.map((file) => file.path));
for (const file of artifacts.files) {
  const absolute = path.join(root, file.path);
  assert.ok(fs.existsSync(absolute), `${file.path} is missing`);
  const content = fs.readFileSync(absolute, 'utf8');
  assert.ok(content === file.content, `${file.path} is stale`);
  assert.ok(Buffer.byteLength(content, 'utf8') <= 1024 * 1024,
    `${file.path} exceeds the publication limit`);
}
const existingShards = fs.readdirSync(path.join(root, 'docs'))
  .filter((name) => /^requirements-coverage-ledger-20261202-(?:baselineFeatures|workflowGroups|mergedAliases|p0ScreenContracts|providerConnectionContracts|providerApplicability)-\d{4}\.json$/.test(name))
  .map((name) => `docs/${name}`);
assert.deepEqual(existingShards.filter((name) => !expectedPaths.has(name)), [],
  'Orphaned requirements shards are present');
const manifest = JSON.parse(fs.readFileSync(path.join(root, filename), 'utf8'));
const ledger = assembleRequirementsLedger(manifest,
  (shard) => fs.readFileSync(path.join(root, shard), 'utf8'));
assert.deepEqual(ledger, generated, 'Shards do not reconstruct the source ledger');
assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,
  'docs/datagrip-provider-connection-contracts-20261203.json'), 'utf8')),
  providerConnectionSource, 'Provider-specific source is stale against its proposal and inventory');
const gateKeys = [
  'entryPoint', 'enabledConditions', 'dialogOrPopup', 'inputAndCancel',
  'errorOutcome', 'successOutcome', 'restartOrPersistence',
];
assert.deepEqual(ledger.gateKeys, gateKeys);
assert.equal(ledger.baselineFeatures.length, 216);
assert.equal(ledger.workflowGroups.filter((row) => row.unit === 'existing-supplemental-workflow-group').length, 15);
assert.equal(ledger.workflowGroups.filter((row) => row.unit === 'new-workflow-group'
  && row.product === 'IntelliJ IDEA').length, 126);
assert.equal(ledger.workflowGroups.filter((row) => row.unit === 'new-workflow-group'
  && row.product === 'DataGrip').length, 43);
assert.equal(ledger.workflowGroups.length, 184);
assert.equal(ledger.mergedAliases.length, 10);
assert.equal(ledger.p0ScreenContracts.length, 46);
assert.equal(ledger.counts.p0ScreenGateContracts, 322);
assert.equal(ledger.counts.heterogeneousRequirementUnits, 446);
assert.equal(ledger.counts.baselineDetailedContractsDocumented
  + ledger.counts.baselineDetailedContractsPending, 216);
assert.equal(ledger.counts.supplementalDetailedContractsDocumented
  + ledger.counts.supplementalDetailedContractsPending, 15);
assert.equal(ledger.counts.baselineDetailedContractsDocumented
  + ledger.counts.supplementalDetailedContractsDocumented, 231);
assert.equal(ledger.counts.baselineDetailedContractsDocumented,
  ledger.baselineFeatures.filter((row) => row.detailedContractState
    === 'documented-acceptance-pending-installed-comparison').length);
assert.equal(ledger.counts.supplementalDetailedContractsDocumented,
  ledger.workflowGroups.filter((row) => row.unit === 'existing-supplemental-workflow-group'
    && row.detailedContractState === 'documented-acceptance-pending-installed-comparison').length);
assert.equal(ledger.counts.baselineDetailedContractsPending,
  ledger.baselineFeatures.filter((row) => row.detailedContractState === 'pending-detailed-contract').length);
assert.equal(ledger.counts.supplementalDetailedContractsPending,
  ledger.workflowGroups.filter((row) => row.unit === 'existing-supplemental-workflow-group'
    && row.detailedContractState === 'pending-detailed-contract').length);

const all = [...ledger.baselineFeatures, ...ledger.workflowGroups, ...ledger.p0ScreenContracts];
const canonicalIds = new Set(all.map((row) => row.id));
assert.equal(canonicalIds.size, all.length, 'Canonical IDs must be unique across units');
const aliasIds = new Set(ledger.mergedAliases.map((row) => row.id));
assert.equal(aliasIds.size, 10, 'Merged candidate IDs must be unique');
for (const alias of ledger.mergedAliases) {
  assert.ok(!canonicalIds.has(alias.id), `${alias.id} was counted twice`);
  assert.ok(canonicalIds.has(alias.canonicalWorkflowId), `${alias.id} has no canonical workflow`);
  for (const relatedId of alias.appliesToWorkflowIds ?? []) {
    assert.ok(canonicalIds.has(relatedId), `${alias.id} references missing workflow ${relatedId}`);
  }
}
const importChildIds = ['IDEA-WF-LOCAL-OPEN-001', 'IDEA-WF-MODEL-IMPORT-001',
  'IDEA-WF-SOURCE-IMPORT-001', 'IDEA-WF-NEW-PROJECT-001', 'IDEA-WF-VCS-CLONE-001'];
assert.deepEqual(ledger.supersededWorkflowIds, [{
  id: 'IDEA-WF-IMPORT-001', counted: false, replacedBy: importChildIds,
  note: 'The previous umbrella combined five independently testable entry and outcome flows.',
}]);
assert.ok(!canonicalIds.has('IDEA-WF-IMPORT-001'));
for (const id of importChildIds) assert.ok(canonicalIds.has(id));
const aliasTarget = Object.fromEntries(ledger.mergedAliases.map((row) => [row.id, row.canonicalWorkflowId]));
assert.equal(aliasTarget['IDEA-OFFICIAL-GAP-024'], 'IDEA-WF-LOCAL-OPEN-001');
assert.equal(aliasTarget['IDEA-OFFICIAL-GAP-027'], 'IDEA-WF-LOCAL-OPEN-001');
assert.equal(aliasTarget['IDEA-OFFICIAL-GAP-025'], 'IDEA-WF-SOURCE-IMPORT-001');
assert.equal(aliasTarget['IDEA-OFFICIAL-GAP-026'], 'IDEA-WF-MODEL-IMPORT-001');
assert.equal(aliasTarget['IDEA-OFFICIAL-GAP-031'], 'IDEA-WF-VCS-CLONE-001');
assert.equal(aliasTarget['IDEA-OFFICIAL-GAP-033'], 'IDEA-WF-NEW-PROJECT-001');
assert.equal(aliasTarget['IDEA-OFFICIAL-GAP-032'], 'IDEA-WF-LOCAL-OPEN-001');
for (const row of all) {
  for (const channel of ['referenceInstalled', 'rocketbrainInstalled', 'pairedSameConditions']) {
    assert.deepEqual(Object.keys(row.currentVerification[channel]), gateKeys, `${row.id} gate keys for ${channel}`);
    for (const key of gateKeys) {
      const state = row.currentVerification[channel][key];
      assert.ok(['not-observed', 'observed', 'failed', 'blocked', 'not-applicable'].includes(state),
        `${row.id}/${channel}/${key} has invalid state ${state}`);
      const evidence = row.currentEvidence?.[channel]?.[key];
      if (state !== 'not-observed') {
        assert.ok(evidence, `${row.id}/${channel}/${key} has no evidence`);
        for (const field of ['version', 'fixtureId', 'recordPath']) {
          assert.ok(typeof evidence[field] === 'string' && evidence[field].trim(),
            `${row.id}/${channel}/${key} lacks ${field}`);
        }
      } else {
        assert.equal(evidence, undefined, `${row.id}/${channel}/${key} has evidence without observation`);
      }
    }
  }
  for (const gate of gateKeys) {
    const paired = row.currentVerification.pairedSameConditions[gate];
    if (paired !== 'observed' && paired !== 'failed') continue;
    assert.equal(row.currentVerification.referenceInstalled[gate], 'observed',
      `${row.id}/${gate} paired result lacks observed reference`);
    assert.ok(['observed', 'failed'].includes(row.currentVerification.rocketbrainInstalled[gate]),
      `${row.id}/${gate} paired result lacks Rocketbrain attempt`);
    if (paired === 'observed') assert.equal(row.currentVerification.rocketbrainInstalled[gate], 'observed');
    assert.equal(new Set(['referenceInstalled', 'rocketbrainInstalled', 'pairedSameConditions']
      .map((channel) => row.currentEvidence[channel][gate].fixtureId)).size, 1,
    `${row.id}/${gate} paired results used different fixtures`);
  }
  assert.deepEqual(Object.keys(row.acceptance), gateKeys, `${row.id} has no seven-gate contract state`);
  if (row.unit === 'baseline-feature' || row.unit === 'existing-supplemental-workflow-group') {
    if (row.detailedContractState === 'pending-detailed-contract') {
      assert.ok(gateKeys.every((gate) => row.acceptance[gate] === 'pending-detailed-contract'),
        `${row.id} falsely presents a generic historical sentence as detailed acceptance`);
      assert.equal(row.provenance.detailedContractFile, null);
    } else {
      assert.equal(row.detailedContractState, 'documented-acceptance-pending-installed-comparison');
      assert.ok(gateKeys.every((gate) => typeof row.acceptance[gate] === 'string'
        && row.acceptance[gate].trim() && row.acceptance[gate] !== 'pending-detailed-contract'),
      `${row.id} has an incomplete detailed acceptance contract`);
      assert.ok(row.provenance.detailedContractFile,
        `${row.id} has no detailed contract source`);
      assert.ok(row.provenance.detailedContractOfficialUrls.length,
        `${row.id} has no detailed contract official URL`);
    }
  } else {
    assert.ok(gateKeys.every((gate) => row.acceptance[gate] !== 'pending-detailed-contract'),
      `${row.id} has an incomplete detailed acceptance contract`);
    }
  assert.ok(row.provenance?.sourceFile, `${row.id} has no source provenance`);
}
const publicBaseline = JSON.parse(fs.readFileSync(path.join(root,
  'docs/reference-requirements-20261201.json'), 'utf8'));
const baselineIds = ledger.baselineFeatures.map((row) => row.id);
assert.deepEqual(baselineIds, publicBaseline.rows.map((row) => row.id),
  'Public 216 baseline IDs and order must be preserved');
const originalMatrixPath = path.join(root, 'research/feature-matrix/feature-matrix.json');
if (fs.existsSync(originalMatrixPath)) {
  const originalMatrix = JSON.parse(fs.readFileSync(originalMatrixPath, 'utf8'));
  assert.deepEqual(baselineIds, originalMatrix.features.map((row) => row.id),
    'Original 216 IDs and order must be preserved');
}
for (const row of ledger.p0ScreenContracts) {
  assert.deepEqual(Object.keys(row.acceptance), gateKeys, `${row.id} has incomplete screen contract`);
  assert.ok(row.provenance.officialUrls.length > 0, `${row.id} needs official source URL`);
  for (const id of row.relatedBaselineFeatureIds) {
    assert.ok(ledger.baselineFeatures.some((feature) => feature.id === id),
      `${row.id} points to nonexistent baseline ID ${id}`);
  }
  assert.ok(Array.isArray(row.relatedWorkflowGroupIds), `${row.id} lacks explicit workflow links`);
  assert.equal(new Set(row.relatedWorkflowGroupIds).size, row.relatedWorkflowGroupIds.length,
    `${row.id} repeats a workflow link`);
  for (const id of row.relatedWorkflowGroupIds) {
    const workflow = ledger.workflowGroups.find((group) => group.id === id);
    assert.ok(workflow, `${row.id} points to nonexistent workflow ID ${id}`);
    assert.ok(workflow.product === row.product || workflow.product === 'IntelliJ IDEA and DataGrip',
      `${row.id} links a workflow from the wrong product ${id}`);
  }
}
const screen = (number) => ledger.p0ScreenContracts[number - 1];
assert.deepEqual(screen(26).relatedWorkflowGroupIds,
  ['IDEA-WF-LOCAL-OPEN-001', 'IDEA-WF-MODEL-IMPORT-001', 'IDEA-WF-SOURCE-IMPORT-001']);
assert.deepEqual(screen(27).relatedWorkflowGroupIds, ['IDEA-WF-NEW-PROJECT-001']);
assert.deepEqual(screen(28).relatedWorkflowGroupIds,
  ['IDEA-WF-LOCAL-OPEN-001', 'IDEA-WF-MODEL-IMPORT-001', 'IDEA-WF-SOURCE-IMPORT-001',
    'IDEA-WF-VCS-CLONE-001']);
assert.deepEqual(screen(29).relatedWorkflowGroupIds, ['IDEA-WF-VCS-CLONE-001']);
assert.deepEqual(screen(30).relatedWorkflowGroupIds,
  ['DG-WF-DATASOURCES-001', 'DG-WF-DATA-SOURCE-TEMPLATES-001',
    'DG-WF-DRIVER-LIBRARIES-001']);
assert.ok(screen(30).relatedBaselineFeatureIds.includes('DG-004'));
assert.ok(screen(30).relatedBaselineFeatureIds.includes('DG-005'));
for (const id of ['IDEA-WF-PROJECT-ANALYSIS-001', 'DG-WF-DRIVER-LIBRARIES-001']) {
  const row = ledger.workflowGroups.find((item) => item.id === id);
  assert.ok(row, `${id}: missing audited workflow`);
  assert.ok(row.provenance.officialUrls.length, `${id}: missing official source`);
  assert.deepEqual(Object.keys(row.acceptance).sort(), [...gateKeys].sort(), `${id}: seven gates`);
  assert.equal(gateKeys.filter((key) => row.currentVerification.pairedSameConditions[key]
    === 'observed').length, 0, `${id}: installed acceptance`);
}
assert.deepEqual([31, 32].map((number) => screen(number).relatedWorkflowGroupIds),
  [['BOTH-WF-FIRST-RUN-001'], ['BOTH-WF-FIRST-RUN-001']]);
assert.deepEqual(screen(33).relatedWorkflowGroupIds, ['DG-WF-PROJECT-001']);
assert.deepEqual(screen(34).relatedWorkflowGroupIds, ['DG-WF-VCS-CLONE-001']);
assert.deepEqual(screen(35).relatedWorkflowGroupIds, ['IDEA-OFFICIAL-GAP-101']);
assert.deepEqual([36, 37].map((number) => screen(number).relatedWorkflowGroupIds),
  [['BOTH-WF-FIND-REPLACE-001'], ['BOTH-WF-FIND-REPLACE-001']]);
assert.deepEqual(Array.from({ length: 8 }, (_, index) => screen(index + 38).relatedWorkflowGroupIds),
  ['001', '002', '003', '020', '059', '088', '119', '130']
    .map((suffix) => [`IDEA-OFFICIAL-GAP-${suffix}`]));
assert.deepEqual(screen(46).relatedWorkflowGroupIds, ['IDEA-WF-DECLARATION-NAVIGATION-001']);
assert.deepEqual(screen(46).relatedBaselineFeatureIds, ['IDEA-015', 'IDEA-071']);
for (const channel of ['referenceInstalled', 'rocketbrainInstalled']) {
  assert.deepEqual(Object.values(screen(46).currentVerification[channel]),
    gateKeys.map(gate => ['entryPoint', 'dialogOrPopup', 'successOutcome'].includes(gate)
      ? 'observed' : 'not-observed'));
}
assert.deepEqual(Object.values(screen(46).currentVerification.pairedSameConditions),
  gateKeys.map(() => 'not-observed'));
const p0WorkflowGroups = ledger.workflowGroups.filter((row) => row.priority === 'P0');
const selectedScreenWorkflowIds = new Set(ledger.p0ScreenContracts
  .flatMap((row) => row.relatedWorkflowGroupIds));
assert.equal(ledger.counts.p0WorkflowGroupsWithSelectedScreenContract,
  p0WorkflowGroups.filter((row) => selectedScreenWorkflowIds.has(row.id)).length);
assert.equal(ledger.counts.p0WorkflowGroupsWithoutSelectedScreenContract,
  p0WorkflowGroups.filter((row) => !selectedScreenWorkflowIds.has(row.id)).length);
assert.equal(ledger.counts.p0WorkflowGroupsWithSelectedScreenContract, 21);
assert.equal(ledger.counts.p0WorkflowGroupsWithoutSelectedScreenContract, 0);

const candidateSource = JSON.parse(fs.readFileSync(path.join(root,
  'docs/idea-official-gap-triage-20261202.json'), 'utf8'));
const sourceCandidateIds = new Set(candidateSource.candidates.map((row) => row.id));
const ledgerCandidateIds = new Set([
  ...ledger.workflowGroups.filter((row) => row.id.startsWith('IDEA-OFFICIAL-GAP-')).map((row) => row.id),
  ...aliasIds,
]);
assert.equal(sourceCandidateIds.size, 134);
assert.deepEqual([...ledgerCandidateIds].sort(), [...sourceCandidateIds].sort(),
  'Every official IDEA candidate must be independent or explicitly merged');
for (const row of ledger.workflowGroups.filter((row) => row.id.startsWith('IDEA-OFFICIAL-GAP-')
  || row.id.startsWith('DG-NEW-') || row.id.startsWith('DG-CAND-'))) {
  assert.deepEqual(Object.keys(row.acceptance), gateKeys, `${row.id} has incomplete acceptance`);
}

const providerMatrix = ledger.providerApplicability;
assert.deepEqual(providerMatrix.stages, ['connection', 'explorer', 'query', 'grid']);
assert.equal(providerMatrix.providers.length, 51);
assert.equal(new Set(providerMatrix.providers.map((row) => row.provider)).size, 51);
const cells = providerMatrix.providers.flatMap((row) => Object.values(row.stages));
assert.equal(cells.length, 204);
assert.equal(cells.filter((cell) => cell.referenceApplicability === 'documented-applicable').length, 138);
assert.equal(cells.filter((cell) => cell.referenceApplicability === 'undetermined').length, 66);
const providerEvidence = JSON.parse(fs.readFileSync(path.join(root,
  'docs/datagrip-provider-stage-evidence-20261202.json'), 'utf8'));
const evidenceKeys = new Set(providerEvidence.evidence.flatMap((record) =>
  record.providers.map((provider) => `${provider}/${record.stage}`)));
const articleScan = JSON.parse(fs.readFileSync(path.join(root,
  'docs/datagrip-provider-article-scan-20261203.json'), 'utf8'));
assert.equal(articleScan.records.length, 29);
for (const record of articleScan.records) {
  for (const stage of ['explorer', 'query', 'grid']) {
    evidenceKeys.add(`${record.provider}/${stage}`);
  }
}
assert.equal(evidenceKeys.size, 87);
assert.equal(ledger.counts.providerDirectEvidenceCells, evidenceKeys.size);
for (const provider of providerMatrix.providers) {
  assert.deepEqual(Object.keys(provider.stages), providerMatrix.stages, `${provider.provider} stage coverage`);
  assert.ok(provider.officialUrl.startsWith('https://www.jetbrains.com/help/datagrip/'),
    `${provider.provider} lacks official provenance`);
  for (const [stage, cell] of Object.entries(provider.stages)) {
    const direct = evidenceKeys.has(`${provider.provider}/${stage}`);
    assert.equal(Boolean(cell.directOfficialEvidence), direct,
      `${provider.provider}/${stage} direct source attribution`);
    if (direct) {
      assert.equal(cell.applicabilityBasis, 'direct-2026.3-provider-stage-article');
      assert.equal(cell.referenceApplicability, 'documented-applicable');
    }
    for (const channel of ['referenceInstalled', 'rocketbrainInstalled', 'pairedSameConditions']) {
      assert.ok(['not-observed', 'observed', 'failed', 'blocked', 'not-applicable'].includes(cell[channel]),
        `${provider.provider} has invalid ${channel} state`);
      const evidence = cell.currentEvidence?.[channel];
      if (cell[channel] === 'not-observed') {
        assert.equal(evidence, undefined);
      } else {
        for (const field of ['version', 'fixtureId', 'recordPath']) {
          assert.ok(typeof evidence?.[field] === 'string' && evidence[field].trim(),
            `${provider.provider} ${channel} lacks ${field}`);
        }
      }
    }
    if (['observed', 'failed'].includes(cell.pairedSameConditions)) {
      assert.equal(cell.referenceInstalled, 'observed');
      assert.ok(['observed', 'failed'].includes(cell.rocketbrainInstalled));
      if (cell.pairedSameConditions === 'observed') assert.equal(cell.rocketbrainInstalled, 'observed');
      assert.equal(new Set(['referenceInstalled', 'rocketbrainInstalled', 'pairedSameConditions']
        .map((channel) => cell.currentEvidence[channel].fixtureId)).size, 1);
    }
  }
}
const connectionContracts = ledger.providerConnectionContracts;
assert.equal(connectionContracts.length, 51);
assert.equal(ledger.counts.providerConnectionContracts, 51);
assert.equal(ledger.counts.providerConnectionGateSlots, 51 * gateKeys.length);
assert.equal(ledger.counts.providerConnectionFullySpecifiedContracts, 0,
  'Provider-specific fields and outcomes are not fully documented yet');
assert.deepEqual(connectionContracts.map((row) => row.priority).reduce((counts, priority) => {
  counts[priority] += 1; return counts;
}, { P0: 0, P1: 0, P2: 0 }), { P0: 7, P1: 16, P2: 28 });
assert.equal(new Set(connectionContracts.map((row) => row.id)).size, 51);
const p0DocumentedConnectionTypes = new Map([
  ['MariaDB', ['tcp', 'unix-socket', 'url-only']],
  ['Microsoft SQL Server', ['default', 'url-only']],
  ['Microsoft SQL Server LocalDB', ['default', 'url-only']],
  ['MySQL', ['tcp', 'unix-socket', 'url-only']],
  ['Oracle', ['sid', 'service-name', 'tns', 'long', 'url-only']],
  ['PostgreSQL', ['default', 'url-only']],
  ['SQLite', ['default', 'url-only']],
]);
assert.equal(p0DocumentedConnectionTypes.size, 7);
const p1DocumentedConnectionTypes = new Map([
  ['Amazon DocumentDB', ['default', 'url-only']],
  ['Amazon DynamoDB', ['default', 'url-only']],
  ['Amazon Redshift', ['default', 'iam-cluster-region', 'url-only']],
  ['Apache Derby', ['embedded-file', 'embedded-in-memory', 'embedded-url-only',
    'remote-default', 'remote-url-only']],
  ['Azure SQL Database', ['default', 'url-only']],
  ['DuckDB', ['default', 'in-memory', 'url-only']],
  ['Google BigQuery', ['default', 'url-only']],
  ['H2', ['remote', 'in-memory', 'embedded', 'url-only']],
  ['HSQLDB', ['local-embedded', 'local-in-memory', 'local-url-only',
    'remote-default', 'remote-url-only']],
  ['MongoDB', ['default', 'atlas-srv', 'url-only']],
  ['Redis', ['standalone', 'cluster', 'url-only']],
  ['Snowflake', ['default', 'url-only']],
]);
assert.equal(p1DocumentedConnectionTypes.size, 12);
const p2DocumentedConnectionTypes = new Map([
  ['Apache Cassandra', ['default', 'url-only']],
  ['Apache Hive', ['default', 'url-only']],
  ['ClickHouse', ['default', 'url-only']],
  ['CockroachDB', ['default', 'url-only']],
  ['Couchbase Query Service', ['default', 'url-only']],
  ['Exasol', ['default', 'url-only']],
  ['Greenplum', ['default', 'url-only']],
  ['IBM Db2 LUW', ['db2-type-4', 'db2-type-2', 'db2-url-only',
    'db2-legacy-type-4', 'db2-legacy-type-2', 'db2-legacy-url-only',
    'jtopen-default', 'jtopen-url-only']],
  ['Sybase ASE', ['sybase-default', 'sybase-url-only', 'jtds-default', 'jtds-url-only']],
  ['Vertica', ['default', 'url-only']],
]);
assert.equal(p2DocumentedConnectionTypes.size, 10);
const p0DocumentedPorts = new Map([
  ['MariaDB', 3306], ['Microsoft SQL Server', 1433],
  ['Microsoft SQL Server LocalDB', null], ['MySQL', 3306],
  ['Oracle', 1521], ['PostgreSQL', 5432], ['SQLite', null],
]);
const p1DocumentedPorts = new Map([
  ['Amazon DocumentDB', 27017], ['Amazon DynamoDB', null],
  ['Amazon Redshift', 5439], ['Apache Derby', 1527],
  ['Azure SQL Database', 10000], ['DuckDB', null], ['Google BigQuery', 443],
  ['H2', 9092], ['HSQLDB', 9001], ['MongoDB', 27017], ['Redis', 6379], ['Snowflake', 443],
]);
const p2DocumentedPorts = new Map([
  ['Apache Cassandra', 9042], ['Apache Hive', 10000],
  ['ClickHouse', 8123], ['CockroachDB', 26257],
  ['Couchbase Query Service', 11210], ['Exasol', null], ['Greenplum', 5432],
  ['IBM Db2 LUW', 50000], ['Sybase ASE', 5000], ['Vertica', 5433],
]);
let p0BranchAcceptanceCases = 0;
let p1BranchAcceptanceCases = 0;
let p2BranchAcceptanceCases = 0;
let basicGenericProcedureCount = 0;
for (const [index, contract] of connectionContracts.entries()) {
  const provider = providerMatrix.providers[index];
  assert.equal(contract.id, `DG-PROV-CONNECT-${String(index + 1).padStart(3, '0')}`);
  assert.ok(!canonicalIds.has(contract.id), `${contract.id} was counted in heterogeneous requirements`);
  assert.equal(contract.provider, provider.provider);
  assert.equal(contract.supportTier, provider.officialSupportTier);
  assert.equal(contract.unit, 'provider-connection-acceptance');
  assert.deepEqual(Object.keys(contract.gates), gateKeys, `${contract.id} lacks provider gates`);
  assert.equal(contract.provenance.sourceFile,
    'docs/datagrip-provider-connection-contracts-20261203.json');
  assert.equal(contract.provenance.generatorFile,
    'scripts/generate-provider-connection-source.mjs');
  assert.equal(contract.provenance.proposalFile,
    'docs/datagrip-provider-specific-census-proposal-20261203.md');
  assert.ok(contract.provenance.officialUrls.includes(contract.referenceArticle));
  assert.ok(contract.provenance.officialUrls.every((url) => {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'www.jetbrains.com'
      && parsed.pathname.startsWith('/help/datagrip/2026.3/')
      && !parsed.username && !parsed.password && !parsed.search && !parsed.hash;
  }));
  assert.notEqual(Boolean(contract.officialDocumentedConnectionDetails),
    Boolean(contract.officialDocumentedBasicProcedure),
    `${contract.id} must have exactly one official documentation classification`);
  if (contract.supportTier === 'basic') {
    assert.deepEqual(contract.documentedVariantKeys, [],
      `${contract.id} infers Basic provider fields without documentation`);
    assert.equal(contract.documentationScope, 'basic-generic-procedure-only');
    const basicProcedure = contract.officialDocumentedBasicProcedure;
    basicGenericProcedureCount += 1;
    assert.equal(basicProcedure?.evidenceKind, 'official-2026.3-basic-generic-procedure');
    assert.equal(basicProcedure.sourceArticle, contract.referenceArticle);
    assert.equal(basicProcedure.sourceArticleHtmlSha256,
      officialTopicByUrl.get(contract.referenceArticle)?.officialHtmlSha256);
    if (officialCache) {
      const slug = new URL(contract.referenceArticle).pathname.split('/').at(-1);
      const body = fs.readFileSync(path.join(officialCache, slug));
      assert.equal(createHash('sha256').update(body).digest('hex'),
        basicProcedure.sourceArticleHtmlSha256);
    }
    assert.equal(basicProcedure.genericEntryRoutes.length, 3);
    assert.equal(basicProcedure.genericDriverPreparation.length, 3);
    assert.ok(contract.provenance.officialUrls.includes(
      'https://www.jetbrains.com/help/datagrip/2026.3/jdbc-drivers.html'));
    assert.equal(basicProcedure.documentedGenericAcceptanceQuestions.length, 5);
    assert.deepEqual(basicProcedure.documentedGenericAcceptanceQuestions.map((row) => row.check),
      ['entry-and-driver-selection', 'driver-files-class-and-conditions',
        'fields-authentication-and-url', 'test-apply-ok-cancel-escape',
        'error-success-and-restart']);
    assert.ok(basicProcedure.documentedGenericAcceptanceQuestions.every((row) =>
      row.documented.sourceArticle === contract.referenceArticle
      && row.documented.documentedBasis.length > 30
      && row.installedOriginalResult === 'not-observed'
      && row.installedRocketbrainResult === 'not-compared'));
    assert.equal(contract.officialDocumentedConnectionDetails, undefined);
  }
  assert.ok(contract.unresolvedProviderDetails.length > 0);
  const detail = contract.officialDocumentedConnectionDetails;
  assert.equal(contract.priority === 'P0', p0DocumentedConnectionTypes.has(contract.provider),
    `${contract.id} P0 source inventory mismatch`);
  const documentedModes = p0DocumentedConnectionTypes.get(contract.provider)
    ?? p1DocumentedConnectionTypes.get(contract.provider)
    ?? p2DocumentedConnectionTypes.get(contract.provider);
  if (documentedModes) {
    assert.equal(detail?.evidenceKind, 'official-2026.3-documentation');
    assert.deepEqual(detail.connectionTypes.map((branch) => branch.key),
      documentedModes);
    assert.deepEqual(Object.keys(detail.authenticationByConnectionType),
      documentedModes);
    assert.ok(detail.providerSpecificBranches.length >= 3);
    assert.equal(detail.defaultPort, p0DocumentedPorts.get(contract.provider)
      ?? p1DocumentedPorts.get(contract.provider)
      ?? p2DocumentedPorts.get(contract.provider) ?? null);
    assert.deepEqual(detail.commonDialogBranchSeeds.credentialStorage,
      ['Never', 'Until restart', 'For session', 'Forever']);
    if (contract.provider === 'DuckDB') {
      assert.deepEqual(detail.commonDialogBranchSeeds.ssh, []);
      assert.deepEqual(detail.commonDialogBranchSeeds.ssl, []);
    } else {
      assert.ok(detail.commonDialogBranchSeeds.ssh.length);
      assert.ok(detail.commonDialogBranchSeeds.ssl.length);
    }
    assert.deepEqual(detail.unresolvedForInstalledComparison,
      contract.unresolvedProviderDetails);
    assert.ok(contract.provenance.officialUrls.includes(detail.commonSources[0]));
    for (const url of Object.values(detail.branchSources ?? {})) {
      assert.ok(contract.provenance.officialUrls.includes(url));
    }
    assert.ok(detail.connectionTypes.every((branch) => branch.uiLabel
      && branch.fields.length && branch.urlBehavior));
    const officialTopic = officialTopicByUrl.get(contract.referenceArticle);
    assert.equal(detail.referenceArticleHtmlSha256, officialTopic?.officialHtmlSha256,
      `${contract.id} official article hash differs from the topic census`);
    if (officialCache) {
      const slug = new URL(contract.referenceArticle).pathname.split('/').at(-1);
      const body = fs.readFileSync(path.join(officialCache, slug));
      assert.equal(createHash('sha256').update(body).digest('hex'),
        detail.referenceArticleHtmlSha256, `${contract.id} cached official article changed`);
    }
    const cases = detail.documentedBranchAcceptanceCases;
    assert.equal(cases.length, detail.connectionTypes.length,
      `${contract.id} lacks a mode-specific acceptance case`);
    if (contract.priority === 'P0') p0BranchAcceptanceCases += cases.length;
    else if (contract.priority === 'P1') p1BranchAcceptanceCases += cases.length;
    else p2BranchAcceptanceCases += cases.length;
    for (const [modeIndex, branch] of detail.connectionTypes.entries()) {
      const modeCase = cases[modeIndex];
      assert.equal(modeCase.id, `${contract.id}/mode/${branch.key}`);
      assert.equal(modeCase.connectionTypeKey, branch.key);
      assert.equal(modeCase.documentedConnectionTypeLabel, branch.uiLabel);
      assert.equal(modeCase.documentedDriverLabel, branch.driverLabel);
      assert.equal(modeCase.acceptanceChecks[0].documented.driverLabel, branch.driverLabel);
      assert.deepEqual(modeCase.documentedFieldNames, branch.fields);
      assert.deepEqual(modeCase.documentedAuthenticationChoices,
        detail.authenticationByConnectionType[branch.key]);
      assert.deepEqual(modeCase.acceptanceChecks[1].documented.conditionalFieldsByAuthentication,
        detail.conditionalFieldsByAuthentication);
      assert.equal(modeCase.authenticationEvidence,
        modeCase.documentedAuthenticationChoices.length ? 'listed-in-provider-article'
          : 'not-enumerated-in-provider-article');
      assert.equal(modeCase.documentedUrlBehavior, branch.urlBehavior);
      assert.equal(modeCase.sourceArticle, contract.referenceArticle);
      assert.equal(modeCase.sourceArticleHtmlSha256, detail.referenceArticleHtmlSha256);
      assert.deepEqual(modeCase.acceptanceChecks.map((check) => check.check),
        ['mode-menu-and-general-fields', 'authentication-menu-and-conditional-fields',
          'url-after-field-edit', 'test-apply-ok-cancel-escape', 'error-success-restart']);
      assert.ok(modeCase.acceptanceChecks.every((check) =>
        check.installedOriginalResult === 'not-observed'
          && check.installedRocketbrainResult === 'not-compared'),
      `${modeCase.id} claims an unverified installed comparison`);
    }
    const original = detail.originalInitialGeneralObservation;
    assert.equal(Boolean(original), ['MariaDB', 'MySQL', 'PostgreSQL'].includes(contract.provider));
    if (original) {
      assert.equal(original.evidenceKind, 'craft-cli-original-initial-general-only');
      assert.ok(fs.existsSync(path.join(root, original.sourceFile)));
      assert.ok(original.unobservedResults.includes('Test Connection'));
      assert.ok(original.unobservedResults.includes('Cancel'));
    }
  } else {
    assert.equal(detail, undefined, `${contract.id} unexpectedly claims a detailed documentation pass`);
  }
  if (contract.provider === 'MySQL') {
    assert.ok(contract.documentedVariantKeys.includes('windows-named-pipe'));
    assert.ok(!detail.connectionTypes.some((branch) => branch.key === 'windows-named-pipe'),
      'Named pipe is a recipe through documented connection types, not its own dropdown option');
    assert.ok(contract.provenance.officialUrls.includes(detail.branchSources['windows-named-pipe']));
    assert.ok(contract.provenance.officialUrls.includes(detail.branchSources['linux-unix-socket']));
  }
  if (contract.provider === 'PostgreSQL') {
    assert.deepEqual(detail.authenticationByConnectionType.default,
      ['pgpass', 'User & Password', 'No auth']);
    assert.equal(detail.advancedAuthenticationRecipe.key, 'kerberos-gss');
    assert.ok(!Object.values(detail.authenticationByConnectionType)
      .flat().includes('Kerberos'), 'Kerberos is a documented advanced recipe');
  }
  if (contract.provider === 'Microsoft SQL Server') {
    assert.ok(!Object.values(detail.authenticationByConnectionType)
      .flat().includes('Windows credentials'));
    assert.deepEqual(detail.authenticationRecipes.map((recipe) => recipe.key),
      ['windows-credentials-jtds']);
    assert.equal(detail.authenticationRecipes[0].connectionType,
      'not-explicit-in-tutorial');
    assert.deepEqual(detail.driverFamilies,
      ['Microsoft SQL Server', 'Microsoft SQL Server (jTds)']);
    assert.ok(contract.provenance.officialUrls.includes(
      detail.branchSources['windows-credentials-jtds']));
  }
  if (contract.provider === 'Microsoft SQL Server LocalDB') {
    assert.equal(detail.defaultPort, null);
    assert.ok(detail.connectionTypes[0].fields.includes('Instance'));
    assert.ok(detail.authenticationByConnectionType.default.includes('Windows credentials'));
  }
  if (contract.provider === 'Oracle') {
    assert.deepEqual(detail.connectionTypes.map((branch) => branch.key),
      ['sid', 'service-name', 'tns', 'long', 'url-only']);
    assert.ok(detail.connectionTypes.find((branch) => branch.key === 'tns')
      .fields.includes('TNSADMIN'));
    assert.deepEqual(detail.documentedTransportModesForNonUrlTypes,
      ['Thin', 'OCI', 'OCI8']);
  }
  if (contract.provider === 'SQLite') {
    assert.equal(detail.defaultPort, null);
    assert.ok(Object.values(detail.authenticationByConnectionType)
      .every((methods) => methods.length === 0));
    assert.ok(detail.authenticationEvidence.includes('does not enumerate'));
    assert.ok(detail.urlExamples.includes('jdbc:sqlite::memory:'));
  }
  if (contract.provider === 'Azure SQL Database') {
    assert.equal(detail.defaultPort, 10000);
    assert.ok(detail.providerSpecificBranches.some((branch) => branch.includes('1433')),
      'The official Azure port text and URL example conflict and must remain unresolved');
    assert.ok(detail.authenticationByConnectionType.default.includes('Azure Active Directory interactive'));
    assert.ok(detail.unresolvedForInstalledComparison.some((item) => item.includes('10000 or 1433')));
  }
  if (contract.provider === 'DuckDB') {
    assert.deepEqual(detail.connectionTypes.map((branch) => branch.key),
      ['default', 'in-memory', 'url-only']);
    assert.ok(Object.values(detail.authenticationByConnectionType).every((methods) => methods.length === 0));
    assert.ok(detail.authenticationEvidence.includes('does not enumerate'));
    assert.ok(detail.urlExamples.includes('jdbc:duckdb:'));
  }
  if (contract.provider === 'Snowflake') {
    assert.ok(detail.authenticationByConnectionType.default.includes('Authenticator'));
    assert.ok(detail.providerSpecificBranches.some((branch) => branch.includes('snowflake_jwt')));
    assert.ok(contract.provenance.officialUrls.includes(detail.branchSources['key-pair']));
    assert.ok(detail.unresolvedForInstalledComparison.some((item) => item.includes('browser SSO')));
  }
  if (contract.provider === 'Amazon DocumentDB') {
    assert.ok(detail.documentationConfidence.scramHashDescriptions.startsWith('ambiguous:'));
    assert.ok(detail.documentationConfidence.serviceAuthenticationCompatibility.startsWith('unknown:'));
    assert.ok(detail.providerSpecificBranches.some((branch) => branch.includes('retryWrites=false')));
    assert.ok(detail.authenticationByConnectionType.default.includes('AWS IAM'));
    assert.ok(detail.conditionalFieldsByAuthentication['SCRAM-SHA-256'].includes('Authentication database'));
  }
  if (contract.provider === 'Amazon Redshift') {
    assert.deepEqual(detail.connectionTypes.map((branch) => branch.key),
      ['default', 'iam-cluster-region', 'url-only']);
    assert.ok(detail.documentationConfidence.samlPluginPath.includes('not an Authentication menu choice'));
    assert.ok(detail.documentationConfidence.samlTutorialWording.startsWith('ambiguous:'));
    assert.ok(detail.authenticationByConnectionType.default.includes('pgpass'));
    assert.ok(detail.connectionTypes[1].fields.includes('Cluster'));
    assert.ok(contract.provenance.officialUrls.includes(detail.branchSources.samlPlugin));
  }
  if (contract.provider === 'Apache Cassandra') {
    assert.equal(contract.priority, 'P2');
    assert.deepEqual(detail.connectionTypes.map((branch) => branch.key),
      ['default', 'url-only']);
    assert.ok(detail.connectionTypes[0].fields.includes('Keyspace'));
    assert.ok(detail.documentationConfidence.sslDriverOptions.includes('not a third Connection type'));
    assert.ok(detail.providerSpecificBranches.some((branch) => branch.includes('sslenabled=true')));
    assert.ok(contract.provenance.officialUrls.includes(detail.branchSources.sslTutorial));
  }
  if (contract.provider === 'Apache Hive') {
    assert.equal(contract.priority, 'P2');
    assert.ok(detail.connectionTypes[0].fields.includes('Schema'));
    assert.ok(detail.urlExamples.includes('jdbc:hive2://127.0.0.1:10000/mySchema'));
    assert.ok(detail.documentationConfidence.urlOnlyCredentialVisibility.startsWith('uncertain:'));
  }
  if (contract.provider === 'ClickHouse') {
    assert.equal(contract.priority, 'P2');
    assert.ok(detail.urlExamples.includes('jdbc:clickhouse://127.0.0.1:8123/myDatabase'));
    assert.ok(detail.providerSpecificBranches.some((branch) => branch.includes('separate from connection-mode')));
    assert.ok(detail.documentationConfidence.urlOnlyCredentialVisibility.startsWith('uncertain:'));
  }
  if (contract.provider === 'CockroachDB') {
    assert.equal(contract.priority, 'P2');
    assert.deepEqual(detail.urlExamples, []);
    assert.ok(detail.documentationConfidence.jdbcUrlTemplate.startsWith('unknown:'));
    assert.ok(detail.documentationConfidence.serverlessOptions.includes('not a third Connection type'));
    assert.ok(detail.authenticationByConnectionType.default.includes('pgpass'));
    assert.ok(detail.providerSpecificBranches.some((branch) => branch.includes('Advanced options')));
  }
  if (contract.provider === 'Couchbase Query Service') {
    assert.equal(contract.priority, 'P2');
    assert.ok(detail.connectionTypes[0].fields.includes('Default bucket'));
    assert.ok(detail.documentationConfidence.bucketUrlNaming.startsWith('ambiguous:'));
    assert.ok(detail.providerSpecificBranches.some((branch) => branch.includes('data editing is not supported')));
    assert.ok(detail.providerSpecificBranches.some((branch) => branch.includes('not Couchbase Analytics')));
  }
  if (contract.provider === 'Exasol') {
    assert.equal(contract.priority, 'P2');
    assert.equal(detail.defaultPort, null);
    assert.ok(detail.documentationConfidence.defaultPort.startsWith('unknown:'));
    assert.ok(detail.urlExamples.includes('jdbc:exa:127.0.0.1:8563'));
    assert.deepEqual(detail.connectionTypes[0].fields, ['Host', 'Port', 'URL']);
  }
  if (contract.provider === 'Greenplum') {
    assert.equal(contract.priority, 'P2');
    assert.deepEqual(detail.authenticationByConnectionType.default,
      ['pgpass', 'User & Password', 'No auth']);
    assert.ok(detail.documentationConfidence.kerberosPath.includes('not listed as an Authentication menu item'));
    assert.ok(detail.providerSpecificBranches.some((branch) => branch.includes('gsslib=sspi')));
    assert.ok(detail.urlExamples.includes('jdbc:postgresql://127.0.0.1:5432/myDatabase'));
  }
  if (contract.provider === 'HSQLDB') {
    assert.equal(contract.priority, 'P1');
    assert.deepEqual(detail.connectionTypes.map((branch) => branch.driverLabel),
      ['HSQLDB (Local)', 'HSQLDB (Local)', 'HSQLDB (Local)',
        'HSQLDB (Remote)', 'HSQLDB (Remote)']);
    assert.ok(detail.connectionTypes[0].fields.includes('If Exists'));
    assert.ok(detail.documentationConfidence.ifExistsSemantics.startsWith('ambiguous:'));
    assert.ok(detail.documentationConfidence.urlOnlyCredentialVisibility.startsWith('uncertain:'));
    assert.ok(detail.urlExamples.includes('jdbc:hsqldb:mem:myDatabase'));
  }
  if (contract.provider === 'IBM Db2 LUW') {
    assert.equal(contract.priority, 'P2');
    assert.deepEqual(detail.connectionTypes.map((branch) => branch.driverLabel),
      ['IBM Db2', 'IBM Db2', 'IBM Db2',
        'IBM Db2 for 9.X, 10.X', 'IBM Db2 for 9.X, 10.X', 'IBM Db2 for 9.X, 10.X',
        'IBM Db2 (JTOpen)', 'IBM Db2 (JTOpen)']);
    assert.ok(detail.documentationConfidence.jtopenCompatibility.startsWith('uncertain:'));
    assert.ok(detail.documentationConfidence.legacyDriverVersions.startsWith('uncertain:'));
    assert.ok(detail.connectionTypes[1].fields.includes('Database'));
    assert.ok(detail.urlExamples.includes('jdbc:as400://127.0.0.1:50000/myDatabase'));
  }
  if (contract.provider === 'Sybase ASE') {
    assert.equal(contract.priority, 'P2');
    assert.deepEqual(detail.authenticationByConnectionType['sybase-default'],
      ['User & Password', 'No auth']);
    assert.deepEqual(detail.authenticationByConnectionType['jtds-default'],
      ['User & Password', 'Domain credentials', 'No auth']);
    assert.deepEqual(detail.conditionalFieldsByAuthentication['Domain credentials'], ['Domain']);
    assert.ok(detail.documentationConfidence.domainCredentials.startsWith('ambiguous:'));
    assert.ok(detail.providerSpecificBranches.some((branch) => branch.includes('not a fifth Connection type')));
  }
  if (contract.provider === 'Vertica') {
    assert.equal(contract.priority, 'P2');
    assert.deepEqual(detail.authenticationByConnectionType.default,
      ['User & Password', 'No auth']);
    assert.ok(detail.documentationConfidence.urlOnlyCredentialVisibility.startsWith('uncertain:'));
    assert.ok(detail.documentationConfidence.resultGridEditing.startsWith('unknown:'));
    assert.ok(detail.urlExamples.includes('jdbc:vertica://127.0.0.1:5433/myDatabase'));
  }
  if (contract.provider === 'Amazon DynamoDB') {
    assert.ok(detail.documentationConfidence.urlOnlyProfileVisibility.startsWith('ambiguous:'));
    assert.ok(detail.conditionalFieldsByAuthentication['AWS Profile'].includes('Profile'));
    assert.ok(detail.providerSpecificBranches.some((branch) => branch.includes('local endpoint')));
    assert.ok(detail.urlExamples.includes('jdbc:dynamodb://localhost:8000'));
    assert.ok(detail.documentedBranchAcceptanceCases.every((modeCase) =>
      modeCase.acceptanceChecks[1].documented.conditionalFieldsByAuthentication['AWS Profile']
        .includes('Profile')));
  }
  if (contract.provider === 'Apache Derby') {
    assert.deepEqual(detail.connectionTypes.map((branch) => branch.driverLabel),
      ['Apache Derby (Embedded)', 'Apache Derby (Embedded)', 'Apache Derby (Embedded)',
        'Apache Derby (Remote)', 'Apache Derby (Remote)']);
    assert.ok(detail.documentationConfidence.embeddedModeLabel.startsWith('ambiguous:'));
    assert.ok(detail.connectionTypes[0].fields.includes('Create Database'));
    assert.ok(detail.documentedBranchAcceptanceCases.every((modeCase) =>
      modeCase.documentedDriverLabel && modeCase.acceptanceChecks[0].documented.driverLabel));
  }
  if (contract.provider === 'MongoDB') {
    assert.ok(detail.documentationConfidence.scramHashDescriptions.startsWith('ambiguous:'));
    assert.ok(detail.documentationConfidence.srvPortVisibility.startsWith('uncertain:'));
    assert.ok(detail.authenticationByConnectionType.default.includes('OIDC/OAuth'));
    assert.deepEqual(detail.advancedPropertiesByAuthentication['OIDC/OAuth'],
      ['oidcAllowedHosts', 'oidcCallbackHost', 'oidcCallbackPort']);
    assert.ok(detail.conditionalFieldsEvidence.includes('not established'));
    assert.ok(detail.urlExamples.some((url) => url.startsWith('mongodb+srv://')));
  }
  if (contract.provider === 'Google BigQuery') {
    assert.deepEqual(Object.keys(detail.modeOutcomeQuestions),
      ['default', 'url-only']);
    assert.ok(detail.documentedOutcomeFlow.save.includes('Database Explorer'));
    assert.ok(detail.documentationConfidence.urlOnlyProjectIdVisibility.startsWith('ambiguous:'));
    assert.ok(detail.documentationConfidence.installedUiAndResults.startsWith('unknown:'));
    assert.ok(detail.authenticationByConnectionType.default.includes('Google User Account'));
    assert.deepEqual(detail.conditionalFieldsByAuthentication['Google Service Account'],
      ['Service account email', 'Key file']);
    assert.deepEqual(detail.conditionalFieldsByAuthentication['Access and Refresh Tokens'],
      ['Access token', 'Refresh token', 'Client ID', 'Client secret']);
    assert.ok(detail.providerSpecificBranches.some((branch) => branch.includes('Authorization Code Required')));
    assert.ok(contract.provenance.officialUrls.includes(detail.branchSources.authenticationRecipes));
  }
  if (contract.provider === 'H2') {
    assert.deepEqual(Object.keys(detail.modeOutcomeQuestions),
      ['remote', 'in-memory', 'embedded', 'url-only']);
    assert.ok(detail.modeOutcomeQuestions.embedded.testCancel.includes('create on disk'));
    assert.ok(detail.documentationConfidence.embeddedUrlOption.includes('example only'));
    assert.ok(detail.documentationConfidence.installedUiAndResults.startsWith('unknown:'));
    assert.deepEqual(detail.connectionTypes.map((branch) => branch.key),
      ['remote', 'in-memory', 'embedded', 'url-only']);
    assert.ok(detail.urlExamples.includes('jdbc:h2:mem:myDatabase'));
    assert.ok(detail.connectionTypes.find((branch) => branch.key === 'embedded').fields.includes('Path'));
  }
  if (contract.provider === 'Redis') {
    assert.deepEqual(Object.keys(detail.modeOutcomeQuestions),
      ['standalone', 'cluster', 'url-only']);
    assert.ok(detail.modeOutcomeQuestions.cluster.errorSuccessRestart.includes('SSH failure'));
    assert.ok(detail.documentationConfidence.clusterGeneratedUrl.startsWith('unknown:'));
    assert.ok(detail.documentationConfidence.installedUiAndResults.startsWith('unknown:'));
    assert.deepEqual(detail.connectionTypes.map((branch) => branch.key),
      ['standalone', 'cluster', 'url-only']);
    assert.ok(detail.connectionTypes.every((branch) => branch.fields.includes('Default key filter')));
    assert.ok(detail.urlExamples.some((url) => url.startsWith('jdbc:redis:cluster://')));
    assert.ok(detail.providerSpecificBranches.some((branch) => branch.includes('data editing is not supported')));
  }
  if (['Amazon DocumentDB', 'Amazon DynamoDB', 'Amazon Redshift',
    'Apache Cassandra', 'Apache Derby', 'Apache Hive', 'ClickHouse',
    'CockroachDB', 'Couchbase Query Service', 'Exasol', 'Greenplum',
    'Google BigQuery', 'H2', 'HSQLDB', 'IBM Db2 LUW', 'MongoDB',
    'Redis', 'Sybase ASE', 'Vertica'].includes(contract.provider)) {
    assert.deepEqual(Object.keys(detail.modeOutcomeQuestions),
      detail.connectionTypes.map((branch) => branch.key));
    assert.ok(detail.documentationConfidence.installedUiAndResults.startsWith('unknown:'));
    for (const modeCase of detail.documentedBranchAcceptanceCases) {
      for (const check of modeCase.acceptanceChecks.slice(3)) {
        assert.ok(check.documented.officialFlow.test.includes('Test Connection'));
        assert.ok(check.documented.officialFlow.save.includes('Database Explorer'));
        assert.ok(check.documented.installedQuestion.includes('restart')
          || check.documented.installedQuestion.includes('Cancel'));
      }
    }
  }
  for (const gate of gateKeys) {
    assert.ok(contract.gates[gate].requirement.includes(contract.provider));
    if (gate !== 'entryPoint') {
      assert.ok(contract.gates[gate].documentationState.endsWith('-pending'));
    }
    for (const channel of ['referenceInstalled', 'rocketbrainInstalled', 'pairedSameConditions']) {
      const state = contract.currentVerification[channel][gate];
      assert.ok(['not-observed', 'observed', 'failed', 'blocked', 'not-applicable'].includes(state));
      const evidence = contract.currentEvidence?.[channel]?.[gate];
      if (state === 'not-observed') assert.equal(evidence, undefined);
      else for (const field of ['version', 'fixtureId', 'recordPath']) {
        assert.ok(typeof evidence?.[field] === 'string' && evidence[field].trim(),
          `${contract.id}/${gate}/${channel} lacks ${field}`);
      }
    }
    if (['observed', 'failed'].includes(contract.currentVerification.pairedSameConditions[gate])) {
      assert.equal(contract.currentVerification.referenceInstalled[gate], 'observed');
      assert.ok(['observed', 'failed'].includes(contract.currentVerification.rocketbrainInstalled[gate]));
      assert.equal(new Set(['referenceInstalled', 'rocketbrainInstalled', 'pairedSameConditions']
        .map((channel) => contract.currentEvidence[channel][gate].fixtureId)).size, 1);
    }
  }
}
assert.equal(p0BranchAcceptanceCases, 19,
  'P0 documented connection modes must not be conflated with 357 paired gates');
assert.equal(p1BranchAcceptanceCases, 36,
  'P1 documented connection modes must not be conflated with 357 paired gates');
assert.equal(p2BranchAcceptanceCases, 28,
  'P2 documented connection modes must not be conflated with 357 paired gates');
assert.equal(basicGenericProcedureCount, 22,
  'Basic generic procedure questions must not be counted as provider modes');
assert.equal(p0DocumentedConnectionTypes.size + p1DocumentedConnectionTypes.size
  + p2DocumentedConnectionTypes.size + basicGenericProcedureCount, 51,
  'All 51 providers need exactly one official documentation classification');
assert.equal(ledger.counts.providerConnectionCurrentPairedObservedGateCells,
  connectionContracts.reduce((total, row) => total + gateKeys.filter((gate) =>
    row.currentVerification.pairedSameConditions[gate] === 'observed').length, 0));
const observedCount = (channel) => all.reduce((total, row) => total + gateKeys
  .filter((key) => row.currentVerification[channel][key] === 'observed').length, 0);
assert.equal(ledger.counts.currentReferenceObservedGateCells, observedCount('referenceInstalled'));
assert.equal(ledger.counts.currentRocketbrainObservedGateCells, observedCount('rocketbrainInstalled'));
assert.equal(ledger.counts.currentPairedObservedGateCells, observedCount('pairedSameConditions'));
const overlay = JSON.parse(fs.readFileSync(path.join(root,
  'docs/requirements-observations-20261202.json'), 'utf8'));
assert.equal(ledger.counts.appliedObservationRecords, overlay.observations.length);
assert.equal(ledger.counts.appliedProviderObservationRecords, overlay.providerObservations.length);
assert.equal(ledger.counts.appliedProviderConnectionObservationRecords,
  overlay.providerConnectionObservations.length);

console.log('Requirements census valid: 216 baseline features; 184 distinct workflow groups; '
  + '46 P0 screen overlays; 0 P0 workflows without selected screen contracts; '
  + '10 merged aliases; 51 providers × 4 stages; '
  + '51 provider connection contracts × 7 gates (separate from 446 heterogeneous units). '
  + `Current installed paired gate observations: ${observedCount('pairedSameConditions')}.`);
