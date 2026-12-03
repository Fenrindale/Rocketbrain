#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { providers } = require('../src/db/data-source-provider-catalog.js');
const contracts = JSON.parse(readFileSync(join(root, 'docs/datagrip-provider-connection-contracts-20261203.json'), 'utf8')).contracts;
const output = join(root, 'docs/datagrip-provider-source-matrix-049.json');
const stages = ['connection', 'explorer', 'sqlExecution', 'resultGrid', 'introspection'];
const bounded = (route, scope, evidence) => ({ status: 'bounded-source', route, scope, evidence });
const absent = scope => ({ status: 'absent-provider-path', route: 'none', scope, evidence: [] });

// These are source routes, not tested DataGrip behavior or installed acceptance.
const profiles = {
  mysql: {
    connection: bounded('central', 'Saved MySQL/MariaDB profile with Test, Apply and selected session.', ['src/db/connection-profiles-vscode.js', 'src/db/mysql.js']),
    explorer: bounded('central', 'Saved profiles, schemas, objects and columns; active and dedicated sessions differ.', ['src/db/database-explorer-tree.js', 'src/db/connection-profiles-vscode.js']),
    sqlExecution: bounded('central', 'Managed SQL console and transaction actions for a connected MySQL/MariaDB session.', ['src/database-workbench.js', 'src/db/mysql.js']),
    resultGrid: bounded('central', 'Table data, reviewed edits and submit/commit in supported tables.', ['src/database-workbench.js', 'src/db/grid.js']),
    introspection: bounded('central', 'MySQL-family catalog/metadata refresh for supported objects.', ['src/db/metadata.js', 'src/db/database-explorer-tree.js'])
  },
  postgresql: {
    connection: bounded('central', 'Approved local PostgreSQL JDBC JAR and bounded route/profile Test/Apply.', ['src/db/jdbc-vscode.js', 'src/db/jdbc-profiles.js']),
    explorer: bounded('central', 'Approved JDBC profile catalog objects and columns; selected schema scope.', ['src/db/jdbc-vscode.js', 'src/db/jdbc.js']),
    sqlExecution: bounded('central', 'Read-only JDBC query and limited PostgreSQL plan actions.', ['src/db/jdbc-vscode.js', 'src/db/postgresql-jdbc.js']),
    resultGrid: bounded('central', 'Read-only query result plus opt-in reviewed single-cell edit for eligible tables.', ['src/db/postgresql-grid-vscode.js', 'src/db/postgresql-object-data.js']),
    introspection: bounded('central', 'JDBC catalog objects and descriptions, subject to driver and schema limits.', ['src/db/jdbc-vscode.js', 'src/db/jdbc.js'])
  },
  sqlite: {
    connection: bounded('central', 'Saved local file profile opens a bounded read-only snapshot.', ['src/db/sqlite-dialog-adapter.js', 'src/db/connection-profiles-vscode.js']),
    explorer: bounded('central', 'Saved file profile, query entry and snapshot tables/views.', ['src/db/sqlite-profile-tree.js', 'src/db/connection-profiles-vscode.js']),
    sqlExecution: bounded('central', 'Read-only SQL against the opened local snapshot.', ['src/db/sqlite-file-vscode.js', 'src/db/sqlite-read.js']),
    resultGrid: bounded('central', 'Snapshot results and separately reviewed single-cell file edits for eligible rows.', ['src/db/sqlite-object-data.js', 'src/db/sqlite-edit-vscode.js']),
    introspection: bounded('central', 'Snapshot table/view catalog with bounded column detail.', ['src/db/sqlite-file.js', 'src/db/sqlite-profile-tree.js'])
  },
  sqlserver: {
    connection: bounded('central', 'Default TCP/JDBC route and locally approved Microsoft driver JAR only.', ['src/db/sqlserver-dialog-adapter.js', 'src/db/connection-profiles-vscode.js']),
    explorer: bounded('central', 'Connected profile, tables/views, columns and query entry.', ['src/db/sqlserver-profile-tree.js', 'src/db/connection-profiles-vscode.js']),
    sqlExecution: bounded('central', 'One local read-only SELECT at a time, at most 500 rows.', ['src/db/sqlserver-dialog-adapter.js', 'src/db/connection-profiles-vscode.js']),
    resultGrid: bounded('central', 'Read-only table/query results; no SQL Server cell commit path.', ['src/db/sqlserver-dialog-adapter.js', 'src/database-workbench.js']),
    introspection: bounded('central', 'Default database tables/views and their columns; not all SQL Server object types.', ['src/db/sqlserver-profile-tree.js', 'src/db/sqlserver-dialog-adapter.js'])
  },
  oracle: {
    connection: bounded('central', 'Oracle JDBC driver review with SID/service profile and catalog Test/Apply.', ['src/db/oracle-dialog-adapter.js', 'src/db/connection-profiles-vscode.js']),
    explorer: bounded('central', 'Saved Oracle profile and returned catalog object names only.', ['src/db/oracle-profile-tree.js', 'src/db/oracle-dialog-adapter.js']),
    sqlExecution: absent('No Oracle profile query console or SQL execution action is connected.'),
    resultGrid: absent('No Oracle profile table-result or edit action is connected.'),
    introspection: bounded('central', 'Catalog object summary only; no column expansion in this profile tree.', ['src/db/oracle-profile-tree.js', 'src/db/oracle-dialog-adapter.js'])
  },
  duckdb: {
    connection: bounded('separate', 'Explicit local DuckDB CLI/file workflow, outside the central data-source dialog.', ['src/db/duckdb-vscode.js', 'src/db/duckdb-cli.js']),
    explorer: bounded('separate', 'Catalog Browse Quick Pick, not a central hierarchical provider tree.', ['src/db/duckdb-vscode.js']),
    sqlExecution: bounded('separate', 'Read-only DuckDB SQL editor and run command.', ['src/db/duckdb-vscode.js', 'src/db/duckdb-cli.js']),
    resultGrid: bounded('separate', 'Read-only HTML result table; no cell edit path.', ['src/db/duckdb-vscode.js']),
    introspection: bounded('separate', 'CLI catalog/describe/functions in the separate workflow.', ['src/db/duckdb-vscode.js', 'src/db/duckdb-cli.js'])
  },
  mongodb: {
    connection: bounded('separate', 'MongoDB host/auth/TLS flow outside the central data-source dialog.', ['src/db/mongodb-vscode.js', 'src/db/mongodb.js']),
    explorer: bounded('separate', 'Database and collection Quick Picks, not a central hierarchical provider tree.', ['src/db/mongodb-vscode.js']),
    sqlExecution: absent('MongoDB uses separate JSON Find/Aggregation actions, not a SQL console.'),
    resultGrid: absent('Documents are previewed separately; an opt-in single-field edit is not a DataGrip result grid.'),
    introspection: bounded('separate', 'Database/collection listing, not relational table/column metadata.', ['src/db/mongodb-vscode.js', 'src/db/mongodb.js'])
  },
  unavailable: Object.fromEntries(stages.map(stage => [stage, absent('No provider-specific source path; a menu entry or generic JDBC fallback is not vendor support.')]))
};

const selected = new Map([
  ['MySQL', 'mysql'], ['MariaDB', 'mysql'], ['PostgreSQL', 'postgresql'],
  ['SQLite', 'sqlite'], ['Microsoft SQL Server', 'sqlserver'], ['Oracle', 'oracle'],
  ['DuckDB', 'duckdb'], ['MongoDB', 'mongodb']
]);
const expectedCatalogStatus = {
  mysql: 'mysql-family-draft', postgresql: 'jdbc-central', sqlite: 'sqlite-file-central',
  sqlserver: 'sqlserver-default-central', oracle: 'oracle-jdbc-central',
  duckdb: 'separate-flow', mongodb: 'separate-flow', unavailable: 'unavailable'
};

assert.equal(providers.length, 51);
assert.equal(contracts.length, 51);
assert.deepEqual(Object.keys(profiles), Object.keys(expectedCatalogStatus));
for (const [profile, descriptor] of Object.entries(profiles)) {
  assert.deepEqual(Object.keys(descriptor), stages, profile);
  for (const [stage, item] of Object.entries(descriptor)) {
    assert.ok(['bounded-source', 'absent-provider-path'].includes(item.status), `${profile}/${stage}`);
    assert.ok(['central', 'separate', 'none'].includes(item.route), `${profile}/${stage}`);
    assert.equal(item.status === 'absent-provider-path', item.route === 'none', `${profile}/${stage}`);
    assert.ok(item.scope && typeof item.scope === 'string', `${profile}/${stage}`);
    for (const pathname of item.evidence) {
      assert.match(pathname, /^src\/[a-z0-9/.-]+\.js$/i);
      assert.ok(existsSync(join(root, pathname)), `${profile}/${stage}: ${pathname}`);
    }
    if (item.status === 'bounded-source') assert.ok(item.evidence.length, `${profile}/${stage}`);
  }
}
const contractByProvider = new Map(contracts.map(contract => [contract.provider, contract]));
assert.equal(contractByProvider.size, 51);
const families = providers.map(provider => {
  const contract = contractByProvider.get(provider.name);
  assert.ok(contract, provider.name);
  assert.equal(contract.supportTier, provider.referenceTier, provider.name);
  const sourceProfile = selected.get(provider.name) || 'unavailable';
  // This generator preserves the 0.49 snapshot. Later provider routes may
  // change the live catalog without retroactively changing that snapshot.
  if (provider.name !== 'H2')
    assert.equal(provider.rocketbrainDialogStatus, expectedCatalogStatus[sourceProfile], provider.name);
  return { id: provider.id, name: provider.name, referenceTier: provider.referenceTier,
    connectionContractId: contract.id, sourceProfile };
});
const counts = Object.fromEntries(Object.keys(profiles).map(profile =>
  [profile, families.filter(item => item.sourceProfile === profile).length]));
assert.equal(counts.unavailable, 43);
const matrix = {
  schemaVersion: 1,
  asOf: '2026-12-03',
  assessedSourceRevision: '6c386249',
  referenceOfficialUrl: 'https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html',
  meaning: 'Bounded source routes only. No row or stage establishes installed parity or full vendor support.',
  installedPairedConnectionGates: 0,
  stageNames: stages,
  sourceProfiles: profiles,
  families,
  counts,
  genericJdbcFallback: {
    path: 'src/db/jdbc-vscode.js',
    scope: 'Other JDBC driver accepts user-supplied JAR/URL in a separate route. It is not assigned to any of the 43 absent provider-specific families.'
  }
};
const serialized = JSON.stringify(matrix, null, 2) + '\n';
if (process.argv[2] === '--write') {
  writeFileSync(output, serialized);
  console.log(`Wrote ${families.length} provider families to ${output}`);
} else if (process.argv[2] === '--check') {
  assert.equal(readFileSync(output, 'utf8'), serialized, 'Provider source matrix is stale. Review source routes, then regenerate.');
  console.log(`Provider source matrix valid: ${families.length} families; ${counts.unavailable} without provider-specific paths; installed paired gates 0.`);
} else {
  throw Error('Usage: node scripts/provider-source-matrix-049.mjs --write|--check');
}
