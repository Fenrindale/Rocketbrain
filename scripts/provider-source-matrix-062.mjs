#!/usr/bin/env node
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const previous = JSON.parse(readFileSync(join(root, 'docs/datagrip-provider-source-matrix-057.json'), 'utf8'));
const output = join(root, 'docs/datagrip-provider-source-matrix-062.json');
assert.equal(previous.families.length, 51);
assert.equal(previous.counts.unavailable, 42);
const next = structuredClone(previous);
next.asOf = '2026-12-04';
next.assessedSourceRevision = 'codex/desktop-062-db-provider source candidate';
next.sourceCandidateVersion = '0.62.0';
next.meaning = '51 documented provider families. Eight have a bounded central connection route, MongoDB has a separate-only route, and 42 have no provider-specific route. DuckDB central Test/Apply and saved read-only query reuse its separate CLI backend; its catalog and HTML results remain separate. One owned-file headless DuckDB test passed; installed paired acceptance remains zero.';
next.sourceProfiles.duckdb.connection = {
  status: 'bounded-source', route: 'central',
  scope: 'Central Test, Apply and Cancel save an existing local DuckDB file and installed CLI path. Only default file mode; no in-memory or URL-only mode. Password never stored.',
  evidence: ['src/db/duckdb-dialog-adapter.js', 'src/db/data-source-dialog-session.js',
    'src/db/connection-profiles-vscode.js', 'desktop/workbench/rocketbrainTitlebar.ts',
    'test/duckdb-dialog-live.integration.test.js']
};
next.sourceProfiles.duckdb.sqlExecution = {
  status: 'bounded-source', route: 'central',
  scope: 'Saved source opens a bound DuckDB read-only SQL editor; Ctrl+Enter runs one bounded SELECT through the CLI and stale editors reject after a source switch. No writes or arbitrary scripts.',
  evidence: ['src/db/connection-profiles-vscode.js', 'src/db/duckdb-vscode.js', 'src/db/duckdb-cli.js']
};
next.sourceProfiles.duckdb.explorer.scope = 'A saved profile leaf appears in Database Explorer and opens its bound read-only query; catalog Browse Quick Pick still belongs to the separate DuckDB workflow. No central hierarchical schema tree.';
next.sourceProfiles.duckdb.resultGrid.scope = 'Read-only HTML result table still belongs to the separate DuckDB workflow; no shared grid or cell edits.';
next.counts.centralConnectionRoutes = 8;
next.counts.separateOnlyConnectionRoutes = 1;
next.counts.noProviderSpecificRoute = 42;
const centralProfiles = new Set(['mysql', 'postgresql', 'sqlite', 'sqlserver', 'oracle', 'h2', 'duckdb']);
assert.equal(next.families.filter(item => centralProfiles.has(item.sourceProfile)).length,
  next.counts.centralConnectionRoutes);
assert.equal(next.families.filter(item => item.sourceProfile === 'mongodb').length,
  next.counts.separateOnlyConnectionRoutes);
assert.equal(next.families.filter(item => item.sourceProfile === 'unavailable').length,
  next.counts.noProviderSpecificRoute);
assert.equal(next.counts.centralConnectionRoutes + next.counts.separateOnlyConnectionRoutes +
  next.counts.noProviderSpecificRoute, 51);
assert.equal(next.installedPairedConnectionGates, 0);
for (const stage of Object.values(next.sourceProfiles.duckdb))
  for (const file of stage.evidence) assert.ok(existsSync(join(root, file)), file);
const expected = JSON.stringify(next, null, 2) + '\n';
if (process.argv[2] === '--check') {
  assert.equal(readFileSync(output, 'utf8'), expected, 'Regenerate the 0.62 provider source matrix.');
  console.log('0.62 provider source matrix valid: 8 central connection, 1 separate-only, 42 absent; installed paired gates 0.');
} else if (process.argv.length === 2) {
  writeFileSync(output, expected);
  console.log(output);
} else throw Error('Usage: node scripts/provider-source-matrix-062.mjs [--check]');
