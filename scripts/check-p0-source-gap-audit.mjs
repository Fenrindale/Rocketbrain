import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRequirementsLedger } from './build-requirements-coverage-ledger.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const audit = JSON.parse(fs.readFileSync(path.join(root, 'docs/p0-source-gap-audit-20261202.json'), 'utf8'));
const expected = new Set(buildRequirementsLedger().p0ScreenContracts.map(row => row.id));
assert.equal(audit.schemaVersion, 1);
assert.equal(audit.screens.length, expected.size);
assert.equal(audit.round9SourceRevision, '0c535fd59d0334659327f6f2d4a7a1c27316734e');
assert.equal(audit.round9InstalledPairedGates, 0);
assert.deepEqual(Object.keys(audit.sourceGateStatusMeaning || {}), ['bounded', 'partial', 'absent', 'host']);
const seen = new Set();
const counts = { 'not-assessed': 0, absent: 0, partial: 0, 'present-bounded': 0 };
const round9Gates = ['entry', 'enablement', 'surface', 'inputCancel', 'error', 'success', 'restart'];
const round9Statuses = new Set(['bounded', 'partial', 'absent', 'host']);
let round9Count = 0;
let sourceGateCount = 0;
for (const row of audit.screens) {
  assert.ok(expected.has(row.id), `Unknown P0 screen: ${row.id}`);
  assert.ok(!seen.has(row.id), `Duplicate P0 screen: ${row.id}`);
  seen.add(row.id);
  assert.ok(Object.hasOwn(counts, row.sourceStatus), `Invalid source status: ${row.id}`);
  counts[row.sourceStatus]++;
  assert.equal(row.pairedInstalled, 'not-observed', `${row.id} claims installed acceptance`);
  assert.deepEqual(Object.keys(row.sourceGateAudit || {}), round9Gates,
    `${row.id} must audit all seven source gates in order`);
  for (const [gate, decision] of Object.entries(row.sourceGateAudit)) {
    sourceGateCount++;
    assert.ok(round9Statuses.has(decision.status), `${row.id}/${gate} has invalid status`);
    assert.ok(typeof decision.finding === 'string' && decision.finding.trim(),
      `${row.id}/${gate} lacks a finding`);
  }
  if (/^P0-SCREEN-0(?:3[1-9]|4[0-6])$/.test(row.id)) {
    round9Count++;
    assert.ok(Number.isInteger(row.priority) && row.priority >= 1 && row.priority <= 3,
      `${row.id} lacks bounded priority`);
    assert.ok(Array.isArray(row.hostEvidence), `${row.id} lacks host evidence disposition`);
    for (const source of row.hostEvidence) {
      assert.ok(source.startsWith('src/vs/') && source.endsWith('.ts') && !source.includes('..'),
        `${row.id} has an invalid pinned Code OSS path`);
    }
  }
  for (const field of ['largestGap', 'nextTask']) {
    assert.ok(typeof row[field] === 'string' && row[field].trim(), `${row.id} lacks ${field}`);
  }
  if (row.sourceStatus === 'present-bounded') {
    assert.ok(row.currentSource?.entry && row.currentSource.surface && row.currentSource.result,
      `${row.id} claims a bounded path without entry, surface and result`);
  }
  for (const stage of ['entry', 'surface', 'result']) {
    const source = row.currentSource?.[stage];
    if (!source) continue;
    assert.ok(typeof source.path === 'string' && source.path.trim() &&
      typeof source.symbol === 'string' && source.symbol.trim() &&
      typeof source.behavior === 'string' && source.behavior.trim(),
    `${row.id}/${stage} has incomplete source evidence`);
    const absolute = path.resolve(root, source.path);
    assert.ok(absolute.startsWith(root + path.sep), `${row.id}/${stage} escapes the repository`);
    assert.ok(fs.existsSync(absolute), `${row.id}/${stage} source file is missing: ${source.path}`);
    assert.ok(fs.statSync(absolute).isFile(), `${row.id}/${stage} is not a file`);
    assert.ok(fs.readFileSync(absolute, 'utf8').includes(source.symbol),
      `${row.id}/${stage} no longer contains ${source.symbol}`);
  }
}
assert.deepEqual(seen, expected);
assert.equal(round9Count, 16);
assert.equal(sourceGateCount, 322);
assert.equal(counts['not-assessed'], 0, 'All 46 selected screens should have a source disposition');
console.log(`P0 source audit valid: ${expected.size} screens and ${sourceGateCount} source gate dispositions; ${counts['not-assessed']} not assessed, ` +
  `${counts.absent} absent, ${counts.partial} partial, ${counts['present-bounded']} present-bounded. ` +
  'This is not an installed UI comparison.');
