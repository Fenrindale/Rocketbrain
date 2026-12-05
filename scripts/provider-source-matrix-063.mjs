#!/usr/bin/env node
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const previous = JSON.parse(readFileSync(join(root, 'docs/datagrip-provider-source-matrix-062.json'), 'utf8'));
const output = join(root, 'docs/datagrip-provider-source-matrix-063.json');
assert.equal(previous.families.length, 51);
assert.equal(previous.counts.centralConnectionRoutes, 8);
assert.equal(previous.counts.separateOnlyConnectionRoutes, 1);
assert.equal(previous.counts.noProviderSpecificRoute, 42);
const next = structuredClone(previous);
next.asOf = '2026-12-04';
next.assessedSourceRevision = 'codex/desktop-063-integration source candidate';
next.sourceCandidateVersion = '0.63.0';
next.meaning = '51 documented provider families: eight bounded central connection routes, one separate-only route, 42 without a provider-specific route. DuckDB saved sources now have a bounded central schema tree and shared read-only result tab. Installed paired acceptance remains zero.';
next.genericJdbcFallback.scope = 'Other JDBC driver accepts user-supplied JAR/URL in a separate route. It is not assigned to any of the ' +
  next.counts.noProviderSpecificRoute + ' absent provider-specific families.';
next.sourceProfiles.duckdb.explorer = {
  status: 'bounded-source', route: 'central',
  scope: 'An active saved file profile expands through schema, tables/views and columns. The first 500 catalog objects and 200 columns are bounded; stale revision, session and object identities fail closed.',
  evidence: ['src/db/duckdb-profile-tree.js', 'src/db/duckdb-object-data.js',
    'src/db/database-explorer-tree.js', 'test/duckdb-central-explorer.test.js']
};
next.sourceProfiles.duckdb.resultGrid = {
  status: 'bounded-source', route: 'central',
  scope: 'Saved-source table and query SELECT results open in the shared read-only Results flow. Exact BIGINT/DECIMAL values are text; editing and writes are unavailable.',
  evidence: ['src/db/duckdb-object-data.js', 'src/db/duckdb-vscode.js',
    'src/database-workbench.js', 'test/duckdb-central-explorer.test.js']
};
next.sourceProfiles.duckdb.introspection = {
  status: 'bounded-source', route: 'central',
  scope: 'The central saved-source tree reads schemas, ordinary tables/views and columns through the read-only CLI. Function search remains in the separate Quick Pick.',
  evidence: ['src/db/duckdb-profile-tree.js', 'src/db/duckdb-cli.js']
};
assert.equal(next.installedPairedConnectionGates, 0);
assert.equal(next.counts.centralConnectionRoutes + next.counts.separateOnlyConnectionRoutes +
  next.counts.noProviderSpecificRoute, 51);
for (const stage of Object.values(next.sourceProfiles.duckdb))
  for (const file of stage.evidence) assert.ok(existsSync(join(root, file)), file);
const expected = JSON.stringify(next, null, 2) + '\n';
if (process.argv[2] === '--check') {
  assert.equal(readFileSync(output, 'utf8'), expected, 'Regenerate the 0.63 provider source matrix.');
  console.log('0.63 provider source matrix valid: 8 central connections, 1 separate-only, 42 absent; installed paired gates 0.');
} else if (process.argv.length === 2) {
  writeFileSync(output, expected);
  console.log(output);
} else throw Error('Usage: node scripts/provider-source-matrix-063.mjs [--check]');
