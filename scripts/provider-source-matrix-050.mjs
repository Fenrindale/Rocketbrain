#!/usr/bin/env node
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const base = JSON.parse(readFileSync(join(root, 'docs/datagrip-provider-source-matrix-049.json'), 'utf8'));
const output = join(root, 'docs/datagrip-provider-source-matrix-050.json');
assert.equal(base.families.length, 51);
assert.equal(base.counts.oracle, 1);
assert.equal(base.installedPairedConnectionGates, 0);
const next = structuredClone(base);
next.sourceCandidateVersion = '0.50.0';
next.assessedSourceRevision = 'codex/oracle-console-050 from 0c535fd5';
next.meaning = 'Bounded source routes only. Oracle query is a narrow SELECT of observed ordinary tables. No installed or live Oracle parity is established.';
next.sourceProfiles.oracle.sqlExecution = {
  status: 'bounded-source', route: 'central',
  scope: 'One simple SELECT projection from an observed ordinary Oracle table; ephemeral password, server read-only transaction, 500-row cap, eight-second query timeout. No functions, joins, filters, scripts or writes.',
  evidence: ['src/db/oracle-read-query.js', 'src/db/oracle-dialog-adapter.js',
    'src/db/connection-profiles-vscode.js', 'runtime/jdbc/DriverWorker.java']
};
next.sourceProfiles.oracle.resultGrid = {
  status: 'bounded-source', route: 'central',
  scope: 'Read-only central result table and observed table data tab. No Oracle cell editing or full DataGrip result-grid behavior.',
  evidence: ['src/db/oracle-profile-tree.js', 'src/db/connection-profiles-vscode.js',
    'src/database-workbench.js']
};
for (const stage of ['sqlExecution', 'resultGrid'])
  for (const file of next.sourceProfiles.oracle[stage].evidence)
    assert.ok(existsSync(join(root, file)), file);
const expected = JSON.stringify(next, null, 2) + '\n';
if (process.argv[2] === '--check') {
  assert.equal(readFileSync(output, 'utf8'), expected, 'Regenerate the 0.50 source matrix after changing its source routes.');
  console.log('0.50 provider source matrix valid: Oracle bounded SQL and read-only result; installed gates 0.');
} else if (process.argv.length === 2) {
  writeFileSync(output, expected);
  console.log(output);
} else {
  throw Error('Usage: node scripts/provider-source-matrix-050.mjs [--check]');
}
