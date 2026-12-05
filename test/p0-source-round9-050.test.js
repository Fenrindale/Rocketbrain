'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const audit = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../docs/p0-source-gap-audit-20261202.json'), 'utf8'));
const byId = new Map(audit.screens.map(row => [row.id, row]));
const recentRows = audit.screens.filter(row => Number(row.id.slice(-3)) >= 31);

test('all 46 P0 screens have seven source dispositions without installed acceptance', () => {
  assert.equal(audit.screens.length, 46);
  assert.equal(recentRows.length, 16);
  assert.equal(audit.screens.filter(row => row.sourceStatus === 'not-assessed').length, 0);
  for (const row of audit.screens) {
    assert.deepEqual(Object.keys(row.sourceGateAudit),
      ['entry', 'enablement', 'surface', 'inputCancel', 'error', 'success', 'restart']);
    assert.equal(row.pairedInstalled, 'not-observed');
  }
  assert.equal(audit.screens.reduce((count, row) => count + Object.keys(row.sourceGateAudit).length, 0), 322);
});

test('high-impact bounded dialogs stay separate from related host commands', () => {
  assert.equal(byId.get('P0-SCREEN-038').sourceGateAudit.success.status, 'bounded');
  assert.equal(byId.get('P0-SCREEN-038').sourceGateAudit.surface.status, 'bounded');
  assert.equal(byId.get('P0-SCREEN-040').sourceStatus, 'present-bounded');
  assert.equal(byId.get('P0-SCREEN-040').sourceGateAudit.success.status, 'bounded');
  assert.equal(byId.get('P0-SCREEN-040').sourceGateAudit.restart.status, 'partial');
  const ideaVcs = byId.get('P0-SCREEN-043');
  const contracts = JSON.parse(fs.readFileSync(path.resolve(__dirname,
    '../docs/requirements-coverage-ledger-20261202-p0ScreenContracts-0001.json'), 'utf8'));
  assert.equal(contracts.items.find(row => row.id === ideaVcs.id).product, 'IntelliJ IDEA');
  assert.equal(ideaVcs.sourceStatus, 'partial');
  assert.equal(ideaVcs.currentSource.result.path, 'src/vcs/idea-directory-mappings-vscode.js');
  assert.ok(Object.values(ideaVcs.currentSource).every(source =>
    !/datagrip/i.test(source.path + ' ' + source.behavior)));
  assert.match(ideaVcs.sourceGateAudit.entry.finding, /Alt\+` popup/);
  assert.match(ideaVcs.largestGap, /separate from DataGrip/);
  assert.equal(byId.get('P0-SCREEN-034').sourceGateAudit.success.status, 'partial');
  assert.equal(byId.get('P0-SCREEN-034').sourceGateAudit.entry.status, 'bounded');
  assert.match(byId.get('P0-SCREEN-034').sourceGateAudit.entry.finding, /Home observation shows no central Clone button/);
  assert.equal(byId.get('P0-SCREEN-045').sourceGateAudit.entry.status, 'host');
  assert.equal(byId.get('P0-SCREEN-036').sourceGateAudit.surface.status, 'bounded');
  assert.equal(byId.get('P0-SCREEN-037').sourceGateAudit.surface.status, 'bounded');
  assert.equal(byId.get('P0-SCREEN-037').pairedInstalled, 'not-observed');
});

test('Data Source screen keeps bounded routes distinct from 51 provider acceptance gates', () => {
  const source = byId.get('P0-SCREEN-030');
  assert.equal(source.sourceStatus, 'partial');
  const census = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../docs/feature-status.json'), 'utf8'));
  assert.equal(census.requirementsCensusCurrent.providerFamiliesWithCentralBoundedRoute, 12);
  assert.equal(census.requirementsCensusCurrent.providerFamiliesWithSeparateBoundedRoute, 1);
  assert.equal(census.requirementsCensusCurrent.providerFamiliesWithoutSpecificRoute, 38);
  assert.equal(census.requirementsCensusCurrent.providerFamiliesWithBasicGenericUserJdbcMenuEntry, 21);
  assert.equal(census.requirementsCensusCurrent.currentPairedInstalledProviderConnectionGates, 0);
  assert.match(source.largestGap, /bounded central adapters for 12 families/);
  assert.match(source.largestGap, /generic user-supplied JDBC entry for 21/);
  assert.match(source.largestGap, /no central route for 17/);
  assert.match(source.largestGap, /all 357 paired provider gates remain open/);
  assert.equal(census.requirementsCensusCurrent.selectedP0ScreenGates, 322);
  assert.equal(census.p0DeclarationNavigation074.currentSourceGateAudit, 'partial-source-wired');
  assert.equal(census.requirementsCensusCurrent.currentPairedInstalledScreenGates, 0);
  assert.equal(census.requirementsCensusCurrent.currentPairedInstalledProviderConnectionGates, 0);
});

test('DataGrip standalone VCS mapping stays a separate candidate from the IDEA screen', () => {
  const candidate = JSON.parse(fs.readFileSync(path.resolve(__dirname,
    '../docs/datagrip-vcs-mapping-candidate-054.json'), 'utf8'));
  assert.equal(candidate.product, 'DataGrip');
  assert.equal(candidate.status, 'candidate-not-canonical');
  assert.equal(Object.keys(candidate.acceptance).length, 7);
  assert.equal(candidate.canonicalCountsUnchanged.selectedScreenContracts, 45);
  assert.equal(audit.screens.length, 46);
  assert.equal(candidate.pairedInstalledAcceptedGateCount, 0);
  assert.ok(!byId.has(candidate.candidateScreenId));
});
