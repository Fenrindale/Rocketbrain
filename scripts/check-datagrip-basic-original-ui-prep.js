// This preparation tool validates public plans and writes only ignored test-profile properties.
// It never launches DataGrip, Craft Anything, a driver, or a network client.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const planFile = path.join(root, 'docs/datagrip-basic-original-ui-observation-prep-20261203.json');
const sourceFile = path.join(root, 'docs/datagrip-provider-connection-contracts-20261203.json');
const overlayFile = path.join(root, 'docs/requirements-observations-20261202.json');
const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
const source = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
const overlay = JSON.parse(fs.readFileSync(overlayFile, 'utf8'));
const prepare = process.argv[2] === '--prepare';
assert.ok(process.argv.length === 2 || prepare && process.argv.length === 3,
  'Usage: node scripts/check-datagrip-basic-original-ui-prep.js [--prepare]');

const expectedProviders = [
  ['DG-PROV-CONNECT-030', 'Amazon Athena', 'athena', 1],
  ['DG-PROV-CONNECT-031', 'Apache Ignite', 'ignite', 2],
  ['DG-PROV-CONNECT-050', 'Trino', 'trino', 22],
];
const expectedGates = ['entryPoint', 'enabledConditions', 'dialogOrPopup',
  'inputAndCancel', 'errorOutcome', 'successOutcome', 'restartOrPersistence'];
assert.equal(plan.schemaVersion, 1);
assert.equal(plan.state, 'preparation-only-no-gui-run');
assert.equal(plan.referenceProduct, 'DataGrip 2026.3');
assert.equal(plan.profileRoot, 'research/captures/datagrip-basic-original-ui-20261203');
assert.equal(plan.profileEnvironmentVariable, 'DATAGRIP_PROPERTIES');
assert.deepEqual(plan.profileProperties, [
  'idea.config.path', 'idea.system.path', 'idea.plugins.path', 'idea.log.path',
]);
assert.deepEqual(plan.policy, {
  profile: 'one-fresh-isolated-profile-per-provider',
  interaction: 'craft-cli-read-and-exact-target-cli-input-only',
  credentials: 'none',
  network: 'no-live-service-or-external-database',
  driver: 'inspect-only-no-download-or-install',
  save: 'no-apply-ok-or-connection-save',
  testConnection: 'do-not-run',
  rawEvidence: 'ignored-research-captures-only',
});
assert.deepEqual(Object.keys(plan.gatePlan), expectedGates);
assert.ok(Object.values(plan.gatePlan).every((instruction) =>
  typeof instruction === 'string' && instruction.length > 30));
assert.equal(plan.providers.length, expectedProviders.length);
assert.ok(Array.isArray(overlay.providerConnectionObservations));

const byId = new Map(source.contracts.map((contract) => [contract.id, contract]));
for (const [index, [id, name, slug, menuOrdinal]] of expectedProviders.entries()) {
  const row = plan.providers[index];
  assert.deepEqual(Object.keys(row), ['id', 'provider', 'slug', 'fixtureId',
    'priorObservedOtherMenuOrdinal', 'priorMenuEvidence', 'captureSubdir']);
  assert.equal(row.id, id);
  assert.equal(row.provider, name);
  assert.equal(row.slug, slug);
  assert.equal(row.captureSubdir, slug);
  assert.equal(row.fixtureId, `dg-basic-original-${slug}-isolated-20261203`);
  assert.equal(row.priorObservedOtherMenuOrdinal, menuOrdinal);
  assert.equal(row.priorMenuEvidence,
    'docs/datagrip-other-submenu-cli-observation-20261203.md');
  const contract = byId.get(id);
  assert.equal(contract?.provider, name);
  assert.equal(contract.supportTier, 'basic');
  assert.equal(contract.documentationScope, 'basic-generic-procedure-only');
  assert.deepEqual(Object.keys(contract.gates), expectedGates);
  const questions = contract.officialDocumentedBasicProcedure?.documentedGenericAcceptanceQuestions;
  assert.equal(questions?.length, 5);
  assert.ok(questions.every((question) => question.installedOriginalResult === 'not-observed'
    && question.installedRocketbrainResult === 'not-compared'));
  assert.ok(!overlay.providerConnectionObservations.some((observation) =>
    observation.requirementId === id), `${id} already has a direct observation`);
}

if (prepare) {
  const profileRoot = path.join(root, plan.profileRoot);
  require('node:child_process').execFileSync('git',
    ['check-ignore', '-q', path.relative(root, profileRoot)], { cwd: root, stdio: 'ignore' });
  function ensureDirectory(dir) {
    if (fs.existsSync(dir)) {
      assert.ok(fs.lstatSync(dir).isDirectory() && !fs.lstatSync(dir).isSymbolicLink(),
        `Refusing a redirected or non-directory path: ${dir}`);
      return;
    }
    ensureDirectory(path.dirname(dir));
    fs.mkdirSync(dir);
  }
  for (const row of plan.providers) {
    const dir = path.join(profileRoot, row.slug);
    for (const part of ['config', 'system', 'plugins', 'log', 'captures']) {
      ensureDirectory(path.join(dir, part));
    }
    const propertiesFile = path.join(dir, 'idea.properties');
    const body = plan.profileProperties.map((key) => {
      const part = key.split('.')[1];
      return `${key}=${path.join(dir, part).replace(/\\/g, '/')}`;
    }).join('\n') + '\n';
    if (fs.existsSync(propertiesFile)) {
      assert.ok(fs.lstatSync(propertiesFile).isFile()
        && !fs.lstatSync(propertiesFile).isSymbolicLink(),
      `Refusing a redirected or non-file profile: ${propertiesFile}`);
      assert.equal(fs.readFileSync(propertiesFile, 'utf8'), body,
        `Refusing to overwrite an existing profile: ${propertiesFile}`);
    } else {
      fs.writeFileSync(propertiesFile, body, { flag: 'wx' });
    }
    console.log(`${row.provider}: isolated properties prepared at ${propertiesFile}`);
  }
} else {
  console.log('Basic original UI plan valid: 3 providers, 7 pending gates each; no GUI launched.');
}
