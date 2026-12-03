'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const audit = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../docs/p0-source-gap-audit-20261202.json'), 'utf8'));
const byId = new Map(audit.screens.map(row => [row.id, row]));
const newRows = audit.screens.filter(row => Number(row.id.slice(-3)) >= 31);

test('all 15 new P0 screens have seven bounded source dispositions without installed acceptance', () => {
  assert.equal(audit.screens.length, 45);
  assert.equal(newRows.length, 15);
  assert.equal(audit.screens.filter(row => row.sourceStatus === 'not-assessed').length, 0);
  for (const row of newRows) {
    assert.deepEqual(Object.keys(row.sourceGateAudit),
      ['entry', 'enablement', 'surface', 'inputCancel', 'error', 'success', 'restart']);
    assert.equal(row.pairedInstalled, 'not-observed');
  }
});

test('high-impact bounded dialogs stay separate from related host commands', () => {
  assert.equal(byId.get('P0-SCREEN-038').sourceGateAudit.success.status, 'bounded');
  assert.equal(byId.get('P0-SCREEN-038').sourceGateAudit.surface.status, 'partial');
  assert.equal(byId.get('P0-SCREEN-040').sourceStatus, 'absent');
  assert.equal(byId.get('P0-SCREEN-043').sourceGateAudit.surface.status, 'partial');
  assert.equal(byId.get('P0-SCREEN-034').sourceGateAudit.success.status, 'partial');
  assert.equal(byId.get('P0-SCREEN-034').sourceGateAudit.entry.status, 'bounded');
  assert.match(byId.get('P0-SCREEN-034').sourceGateAudit.entry.finding, /Home observation shows no central Clone button/);
  assert.equal(byId.get('P0-SCREEN-045').sourceGateAudit.entry.status, 'host');
  assert.equal(byId.get('P0-SCREEN-036').sourceGateAudit.surface.status, 'host');
  assert.equal(byId.get('P0-SCREEN-037').sourceGateAudit.surface.status, 'host');
});

test('Data Source screen keeps six bounded families distinct from 51 vendor parity gates', () => {
  const source = byId.get('P0-SCREEN-030');
  assert.match(source.largestGap, /six|MySQL, MariaDB, PostgreSQL, SQLite, SQL Server and Oracle/);
  assert.equal(source.sourceStatus, 'partial');
  const census = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../docs/feature-status.json'), 'utf8'));
  assert.equal(census.requirementsCensusCurrent.selectedP0ScreenGates, 315);
  assert.equal(census.requirementsCensusCurrent.currentPairedInstalledScreenGates, 0);
  assert.equal(census.requirementsCensusCurrent.currentPairedInstalledProviderConnectionGates, 0);
});
