#!/usr/bin/env node
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const base = JSON.parse(readFileSync(join(root, 'docs/datagrip-provider-source-matrix-050.json'), 'utf8'));
const output = join(root, 'docs/datagrip-provider-source-matrix-057.json');
assert.equal(base.families.length, 51);
assert.equal(base.counts.unavailable, 43);
assert.equal(base.installedPairedConnectionGates, 0);
const next = structuredClone(base);
next.sourceCandidateVersion = '0.57.0';
next.assessedSourceRevision = 'codex/h2-provider-057 source candidate';
next.meaning = 'Bounded source routes only. H2 uses an approved local JAR and existing read-only file or loopback TCP connection. In-memory is unavailable. No installed paired parity is established.';
next.sourceProfiles.h2 = {
  connection: { status: 'bounded-source', route: 'central',
    scope: 'Central Test, Apply and Cancel for approved local H2 JAR; Remote loopback, existing Embedded file, or constrained URL only. In-memory is disabled; password never stored.',
    evidence: ['src/db/h2-jdbc-route.js', 'src/db/h2-dialog-adapter.js', 'src/db/data-source-dialog-session.js'] },
  explorer: { status: 'bounded-source', route: 'central',
    scope: 'Saved profile, observed ordinary tables and columns, query entry and disconnect. No full H2 object hierarchy or schema filtering.',
    evidence: ['src/db/h2-profile-tree.js', 'src/db/connection-profiles-vscode.js'] },
  sqlExecution: { status: 'bounded-source', route: 'central',
    scope: 'One restricted read-only SELECT through the approved JDBC worker; at most 500 rows. No direct function calls, scripts or writes; database-defined code remains a trust risk.',
    evidence: ['src/db/h2-dialog-adapter.js', 'src/db/connection-profiles-vscode.js', 'src/database-workbench.js'] },
  resultGrid: { status: 'bounded-source', route: 'central',
    scope: 'Read-only central query/table result. No cell edit, row submit or full DataGrip grid behavior.',
    evidence: ['src/db/h2-profile-tree.js', 'src/database-workbench.js'] },
  introspection: { status: 'bounded-source', route: 'central',
    scope: 'JDBC catalog ordinary-table names and column descriptions from an open source; not all H2 objects.',
    evidence: ['src/db/h2-dialog-adapter.js', 'src/db/h2-profile-tree.js', 'runtime/jdbc/DriverWorker.java'] }
};
for (const stage of Object.values(next.sourceProfiles.h2))
  for (const file of stage.evidence) assert.ok(existsSync(join(root, file)), file);
const family = next.families.find(item => item.name === 'H2');
assert.equal(family.sourceProfile, 'unavailable');
family.sourceProfile = 'h2';
next.counts.h2 = 1;
next.counts.unavailable = 42;
assert.equal(next.families.length, 51);
assert.equal(next.installedPairedConnectionGates, 0);
const expected = JSON.stringify(next, null, 2) + '\n';
if (process.argv[2] === '--check') {
  assert.equal(readFileSync(output, 'utf8'), expected, 'Regenerate the 0.57 provider source matrix.');
  console.log('0.57 provider source matrix valid: H2 bounded central route; installed paired gates 0.');
} else if (process.argv.length === 2) {
  writeFileSync(output, expected);
  console.log(output);
} else throw Error('Usage: node scripts/provider-source-matrix-057.mjs [--check]');
