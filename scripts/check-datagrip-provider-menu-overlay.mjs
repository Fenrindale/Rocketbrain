import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const overlayFile = 'docs/datagrip-provider-menu-overlay-20261203.json';
const observationFile = 'docs/datagrip-provider-menu-cli-observation-20261203.md';
const otherObservationFile = 'docs/datagrip-other-submenu-cli-observation-20261203.md';
const catalogFile = 'docs/datagrip-provider-connection-contracts-20261203.json';

export function checkProviderMenuOverlay(root = repositoryRoot) {
  const overlay = JSON.parse(fs.readFileSync(path.join(root, overlayFile), 'utf8'));
  const observation = fs.readFileSync(path.join(root, observationFile), 'utf8');
  const otherObservation = fs.readFileSync(path.join(root, otherObservationFile), 'utf8');
  const catalog = JSON.parse(fs.readFileSync(path.join(root, catalogFile), 'utf8'));
  assert.equal(overlay.schemaVersion, 1);
  assert.equal(overlay.observationRecord, observationFile);
  assert.equal(overlay.officialFamilyCatalog, catalogFile);
  assert.equal(overlay.officialFamilySourceUrl,
    'https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html');
  assert.equal(overlay.otherSubmenu, 'observed-menu-only');
  assert.equal(overlay.otherObservationRecord, otherObservationFile);
  assert.equal(overlay.otherHeading, 'Basic Support');
  assert.ok(otherObservation.includes('**Basic Support**'));

  const observed = [];
  for (const line of observation.split(/\r?\n/)) {
    if (!/^\|\s*\d+\s*\|/.test(line)) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    for (let i = 0; i < cells.length; i += 2) {
      if (/^\d+$/.test(cells[i])) observed.push({ order: Number(cells[i]), menuLabel: cells[i + 1] });
    }
  }
  observed.sort((a, b) => a.order - b.order);
  assert.equal(observed.length, 31, 'The captured Complete Support group must have 31 rows');
  assert.deepEqual(overlay.entries.map(({ order, menuLabel }) => ({ order, menuLabel })), observed,
    'The menu overlay must preserve the captured labels and order');
  assert.deepEqual(overlay.entries.map((entry) => entry.order),
    Array.from({ length: 31 }, (_, index) => index + 1));
  assert.equal(new Set(overlay.entries.map((entry) => entry.menuLabel)).size, 31);

  const completeFamilies = new Map(catalog.contracts
    .filter((row) => row.supportTier === 'complete').map((row) => [row.id, row.provider]));
  assert.equal(completeFamilies.size, 29, 'The official family catalog must retain 29 complete types');
  assert.equal(catalog.contracts.length, 51, 'The family contracts are not menu rows');
  const special = new Map([
    [1, { menuLabel: 'Amazon Aurora MySQL', familyId: 'DG-PROV-CONNECT-022',
      relation: 'cloud-entry-variant', mappingState: 'official-cloud-family' }],
    [9, { menuLabel: 'Azure Synapse Analytics', familyId: 'DG-PROV-CONNECT-007',
      relation: 'cloud-entry-variant', mappingState: 'official-cloud-family' }],
    [12, { menuLabel: 'Couchbase Server', familyId: 'DG-PROV-CONNECT-010',
      relation: 'label-alias-candidate', mappingState: 'pending-provider-dialog-observation' }],
  ]);
  for (const entry of overlay.entries) {
    const familyName = completeFamilies.get(entry.familyId);
    assert.ok(familyName, `Menu row ${entry.order} has no complete-support family`);
    const expected = special.get(entry.order);
    if (expected) {
      for (const [key, value] of Object.entries(expected)) assert.equal(entry[key], value);
    } else {
      assert.equal(entry.menuLabel, familyName,
        `Menu row ${entry.order} needs an explicit variant or alias state`);
      assert.equal(entry.relation, 'same-label');
      assert.equal(entry.mappingState, 'documented-family');
    }
  }
  assert.equal(overlay.entries.filter((entry) => entry.relation === 'same-label').length, 28);
  assert.equal(overlay.entries.filter((entry) => entry.relation === 'cloud-entry-variant').length, 2);
  assert.equal(overlay.entries.filter((entry) => entry.relation === 'label-alias-candidate').length, 1);
  assert.deepEqual(new Set(overlay.entries.map((entry) => entry.familyId)),
    new Set(completeFamilies.keys()), 'All 29 documented complete families need a menu mapping');

  const observedOther = [];
  for (const line of otherObservation.split(/\r?\n/)) {
    if (!/^\|\s*\d+\s*\|/.test(line)) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    for (let i = 0; i < cells.length; i += 2) {
      if (/^\d+$/.test(cells[i])) observedOther.push({ order: Number(cells[i]), menuLabel: cells[i + 1] });
    }
  }
  observedOther.sort((a, b) => a.order - b.order);
  assert.equal(observedOther.length, 23, 'The captured Other submenu must have 23 rows');
  assert.deepEqual(overlay.otherEntries.map(({ order, menuLabel }) => ({ order, menuLabel })),
    observedOther, 'The Other overlay must preserve the captured labels and order');
  assert.deepEqual(overlay.otherEntries.map((entry) => entry.order),
    Array.from({ length: 23 }, (_, index) => index + 1));
  assert.equal(new Set(overlay.otherEntries.map((entry) => entry.menuLabel)).size, 23);
  const basicFamilies = new Map(catalog.contracts
    .filter((row) => row.supportTier === 'basic').map((row) => [row.id, row.provider]));
  assert.equal(basicFamilies.size, 22);
  for (const entry of overlay.otherEntries) {
    if (entry.menuLabel === 'InfluxDB') {
      assert.equal(entry.order, 11);
      assert.equal(entry.familyId, null);
      assert.equal(entry.relation, 'menu-only-unresolved');
      assert.equal(entry.mappingState, 'pending-provider-dialog-observation');
    } else {
      assert.equal(entry.menuLabel, basicFamilies.get(entry.familyId),
        `Other row ${entry.order} lacks a matching documented family`);
      assert.equal(entry.relation, 'same-label');
      assert.equal(entry.mappingState, 'documented-family');
    }
  }
  assert.deepEqual(new Set(overlay.otherEntries.filter((entry) => entry.familyId)
    .map((entry) => entry.familyId)), new Set(basicFamilies.keys()));
  return { observedMenuEntries: 31, officialCompleteFamilies: 29, cloudEntryVariants: 2,
    unresolvedLabelAliases: 1, observedOtherEntries: 23, officialBasicFamilies: 22,
    unresolvedMenuOnlyEntries: 1, otherSubmenu: overlay.otherSubmenu };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(`DataGrip menu overlay valid: ${JSON.stringify(checkProviderMenuOverlay())}`);
}
