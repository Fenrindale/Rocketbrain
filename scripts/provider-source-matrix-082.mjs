#!/usr/bin/env node
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const previous = JSON.parse(readFileSync(join(root, 'docs/datagrip-provider-source-matrix-063.json'), 'utf8'));
const output = join(root, 'docs/datagrip-provider-source-matrix-082.json');
assert.equal(previous.families.length, 51);
assert.deepEqual([previous.counts.centralConnectionRoutes, previous.counts.separateOnlyConnectionRoutes,
  previous.counts.noProviderSpecificRoute], [8, 1, 42]);
const next = structuredClone(previous);
next.asOf = '2026-12-04';
next.assessedSourceRevision = 'codex/source-082-hsqldb source candidate';
next.sourceCandidateVersion = '0.82.0';
next.meaning = '51 documented provider families: nine bounded central connection routes, one separate-only route, 41 without a provider-specific route. HSQLDB adds existing Embedded file and loopback Remote default with Explorer, limited read-only SQL/results and metadata. In-memory and URL only are absent. Installed paired acceptance remains zero.';
next.sourceProfiles.hsqldb = {
  connection: { status: 'bounded-source', route: 'central',
    scope: 'Central Test, Apply and Cancel for approved HSQLDB 2.7.4 JDBC JAR; existing local Embedded file or loopback Remote default. In-memory and URL only are disabled; passwords are never stored.',
    evidence: ['src/db/hsqldb-jdbc-route.js', 'src/db/hsqldb-dialog-adapter.js',
      'src/db/data-source-dialog-session.js', 'desktop/workbench/rocketbrainTitlebar.ts'] },
  explorer: { status: 'bounded-source', route: 'central',
    scope: 'A saved HSQLDB source expands observed ordinary tables and columns after a reviewed connection.',
    evidence: ['src/db/hsqldb-profile-tree.js', 'src/db/database-explorer-tree.js',
      'src/db/connection-profiles-vscode.js'] },
  sqlExecution: { status: 'bounded-source', route: 'central',
    scope: 'Source-bound console accepts simple SELECTs against observed ordinary tables only. A changed source, file, session or driver fails closed.',
    evidence: ['src/db/hsqldb-dialog-adapter.js', 'src/db/connection-profiles-vscode.js',
      'test/hsqldb-provider.integration.test.js'] },
  resultGrid: { status: 'bounded-source', route: 'central',
    scope: 'Table and console SELECT results use the shared read-only Results path; writes and cell editing are unavailable.',
    evidence: ['src/database-workbench.js', 'src/db/connection-profiles-vscode.js',
      'test/hsqldb-command-bridge.test.js'] },
  introspection: { status: 'bounded-source', route: 'central',
    scope: 'JDBC catalog and column metadata back the saved-source tree. Additional schema selection is unavailable.',
    evidence: ['runtime/jdbc/DriverWorker.java', 'src/db/hsqldb-profile-tree.js',
      'test/hsqldb-provider.integration.test.js'] }
};
const family = next.families.find(item => item.name === 'HSQLDB');
assert.equal(family?.sourceProfile, 'unavailable');
family.sourceProfile = 'hsqldb';
next.counts.hsqldb = 1;
next.counts.unavailable = 41;
next.counts.centralConnectionRoutes = 9;
next.counts.noProviderSpecificRoute = 41;
next.genericJdbcFallback.scope = 'Other JDBC driver accepts user-supplied JAR/URL in a separate route. It is not assigned to any of the ' +
  next.counts.noProviderSpecificRoute + ' absent provider-specific families.';
assert.equal(next.installedPairedConnectionGates, 0);
assert.equal(next.counts.centralConnectionRoutes + next.counts.separateOnlyConnectionRoutes +
  next.counts.noProviderSpecificRoute, 51);
for (const stage of Object.values(next.sourceProfiles.hsqldb))
  for (const file of stage.evidence) assert.ok(existsSync(join(root, file)), file);
const expected = JSON.stringify(next, null, 2) + '\n';
if (process.argv[2] === '--check') {
  assert.equal(readFileSync(output, 'utf8'), expected, 'Regenerate the 0.82 provider source matrix.');
  console.log('0.82 provider source matrix valid: 9 central connections, 1 separate-only, 41 absent; installed paired gates 0.');
} else if (process.argv.length === 2) {
  writeFileSync(output, expected);
  console.log(output);
} else throw Error('Usage: node scripts/provider-source-matrix-082.mjs [--check]');
