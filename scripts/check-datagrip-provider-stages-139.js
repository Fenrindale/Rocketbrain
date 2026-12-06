const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const parent = read('docs/datagrip-provider-depth-recheck-135.json');
const contracts = read('docs/datagrip-provider-connection-contracts-20261203.json');
const output = path.join(root, 'docs/datagrip-provider-stages-139.json');
const common = ['desktop/workbench/rocketbrainTitlebar.ts',
  'src/db/connection-profiles-vscode.js', 'src/db/data-source-dialog-session.js'];

// The stage labels describe reviewed source routes, not provider parity or
// successful connections to a user's database.
const selected = [
  ['MySQL', 'native-mysql2', 'src/db/mysql.js', 'src/db/database-explorer-tree.js',
    'src/database-workbench.js', 'bounded-edit-commit', 'src/db/grid.js',
    'Eligible MySQL tables support reviewed row edits and submit/commit.'],
  ['MariaDB', 'native-mysql2', 'src/db/mysql.js', 'src/db/database-explorer-tree.js',
    'src/database-workbench.js', 'bounded-edit-commit', 'src/db/grid.js',
    'Eligible MariaDB tables support reviewed row edits and submit/commit.'],
  ['PostgreSQL', 'approved-local-jdbc', 'src/db/jdbc-vscode.js', 'src/db/jdbc-vscode.js',
    'src/db/postgresql-jdbc.js', 'conditional-single-cell-edit', 'src/db/postgresql-grid-vscode.js',
    'Approved pgJDBC, selected schema, read-only query and eligible one-cell review.'],
  ['Microsoft SQL Server', 'approved-local-jdbc', 'src/db/sqlserver-dialog-adapter.js',
    'src/db/sqlserver-profile-tree.js', 'src/db/sqlserver-dialog-adapter.js',
    'read-only-result', 'src/database-workbench.js',
    'Default JDBC route, bounded catalog and one read-only SELECT; no cell commit.'],
  ['Oracle', 'approved-local-jdbc', 'src/db/oracle-dialog-adapter.js',
    'src/db/oracle-profile-tree.js', 'src/db/oracle-read-query.js',
    'read-only-result', 'src/database-workbench.js',
    'SID/service JDBC route; only a simple SELECT of an observed table; no cell commit.'],
  ['SQLite', 'bundled-sqlite-wasm', 'src/db/worker.js',
    'src/db/sqlite-profile-tree.js', 'src/db/sqlite-file-vscode.js',
    'conditional-single-cell-edit', 'src/db/sqlite-edit-vscode.js',
    'Local file snapshot, read query and eligible reviewed one-cell file update.'],
  ['DuckDB', 'selected-local-cli', 'src/db/duckdb-dialog-adapter.js',
    'src/db/duckdb-profile-tree.js', 'src/db/duckdb-vscode.js',
    'read-only-result', 'src/database-workbench.js',
    'Default file, per-query in-memory and bounded local URL modes; SELECT result is read-only.'],
  ['H2', 'approved-local-jdbc', 'src/db/h2-dialog-adapter.js',
    'src/db/h2-profile-tree.js', 'src/db/h2-dialog-adapter.js',
    'read-only-result', 'src/database-workbench.js',
    'Restricted local or loopback JDBC modes, ordinary-table catalog and SELECT.'],
  ['HSQLDB', 'approved-local-jdbc', 'src/db/hsqldb-dialog-adapter.js',
    'src/db/hsqldb-profile-tree.js', 'src/db/hsqldb-dialog-adapter.js',
    'read-only-result', 'src/database-workbench.js',
    'Existing embedded file or loopback JDBC; observed-table SELECT only.'],
  ['Apache Derby', 'approved-local-jdbc', 'src/db/derby-dialog-adapter.js',
    'src/db/derby-profile-tree.js', 'src/db/derby-dialog-adapter.js',
    'read-only-result', 'src/database-workbench.js',
    'Existing embedded database and bounded read-only JDBC route.'],
  ['CockroachDB', 'approved-local-pgjdbc', 'src/db/cockroach-dialog-adapter.js',
    'src/db/cockroach-profile-tree.js', 'src/db/cockroach-dialog-adapter.js',
    'read-only-result', 'src/database-workbench.js',
    'Default connection and one selected schema; URL-only, writes and grid edit unavailable.'],
  ['Firebird', 'approved-local-jaybird', 'src/db/firebird-dialog-adapter.js',
    'src/db/firebird-profile-tree.js', 'src/db/firebird-dialog-adapter.js',
    'read-only-result', 'src/database-workbench.js',
    'Basic-tier host/port JDBC route; simple observed-table SELECT only.'],
  ['MongoDB', 'mongodb-node-driver', 'src/db/mongodb.js', 'src/db/mongodb-vscode.js',
    'src/db/mongodb-vscode.js', 'document-field-action-not-grid', 'src/db/mongodb-vscode.js',
    'Separate setup and JSON Find/Aggregation; no central SQL/result-grid route.'],
  ['Databricks', 'user-supplied-jdbc-only', 'src/db/jdbc-vscode.js',
    'src/db/custom-jdbc-source-adapter.js', 'src/db/jdbc-vscode.js',
    'no-named-grid-edit', 'src/db/custom-jdbc-source-adapter.js',
    'Generic local JAR/Class/URL entry only; no Databricks-specific adapter or verified server.'],
  ['Microsoft SQL Server LocalDB', 'no-named-driver', 'src/db/data-source-provider-catalog.js',
    'src/db/data-source-adapter-registry.js', 'src/db/data-source-adapter-registry.js',
    'no-named-grid-edit', 'src/db/data-source-adapter-registry.js',
    'No named LocalDB setup; the SQL Server TCP/JDBC route does not establish LocalDB parity.'],
  ['Amazon Redshift', 'no-named-driver', 'src/db/data-source-provider-catalog.js',
    'src/db/data-source-adapter-registry.js', 'src/db/data-source-adapter-registry.js',
    'no-named-grid-edit', 'src/db/data-source-adapter-registry.js',
    'Listed Complete-tier provider, but no named setup or Redshift-specific path.']
];

const parentByName = new Map(parent.rows.map(row => [row.name, row]));
const contractById = new Map(contracts.contracts.map(row => [row.id, row]));
const stages = ['setupEntry', 'driverPreparation', 'testAndSave', 'explorer', 'sqlExecution', 'gridEdit'];
if (parent.rows.length !== 51 || contracts.contracts.length !== 51 || parent.currentInstalledPairedConnectionGates !== 0 ||
    parent.requiredInstalledPairedConnectionGates !== 357 || selected.length !== 16) {
  throw Error('The provider census changed; review the stage audit before regenerating it.');
}
const seen = new Set();
const rows = selected.map(([name, driverStatus, driverFile, explorerFile, sqlFile,
  gridStatus, gridFile, limit]) => {
  const source = parentByName.get(name);
  if (!source || seen.has(name) || !contractById.has(source.connectionContractId))
    throw Error('Stage provider/contract mismatch: ' + name);
  seen.add(name);
  const route = source.sourceRoute;
  const central = route === 'bounded-central', separate = route === 'separate-only';
  const generic = route === 'generic-user-jdbc-entry';
  const testFile = name === 'SQLite' ? 'src/db/sqlite-dialog-adapter.js' : driverFile;
  const stage = (status, evidence) => ({ status, evidence });
  const row = {
    provider: name, connectionContractId: source.connectionContractId,
    referenceTier: source.referenceTier, sourceRoute: route, sourceLimit: limit,
    stages: {
      setupEntry: stage(route, central ? common : separate ?
        ['src/db/data-source-provider-catalog.js', 'src/db/mongodb-vscode.js'] : generic ?
          ['src/db/data-source-provider-catalog.js', 'src/db/jdbc-vscode.js', ...common] :
          ['src/db/data-source-provider-catalog.js', 'src/db/data-source-adapter-registry.js']),
      driverPreparation: stage(driverStatus, [driverFile]),
      testAndSave: stage(central ? 'bounded-central-test-apply' : separate ? 'separate-connect' :
        generic ? 'generic-jdbc-test-apply-conditional' : 'no-named-test-apply',
      central ? ['src/db/data-source-dialog-session.js', testFile] : separate ?
        ['src/db/mongodb-vscode.js'] : generic ?
          ['src/db/jdbc-vscode.js', 'src/db/custom-jdbc-source-adapter.js'] :
          ['src/db/data-source-dialog-session.js']),
      explorer: stage(central ? 'bounded-catalog' : separate ? 'separate-database-collection-picks' :
        generic ? 'generic-jdbc-catalog-conditional' : 'no-named-explorer', [explorerFile]),
      sqlExecution: stage(central ? name === 'MySQL' || name === 'MariaDB' ? 'managed-mysql-sql' :
        'bounded-read-only-sql' : separate ? 'json-find-aggregation-not-sql' :
        generic ? 'generic-read-only-jdbc-conditional' : 'no-named-sql', [sqlFile]),
      gridEdit: stage(gridStatus, [gridFile])
    },
    pairedOriginalAndInstalledAccepted: 0
  };
  for (const key of stages) for (const file of row.stages[key].evidence) {
    if (!fs.statSync(path.join(root, file), { throwIfNoEntry: false })?.isFile())
      throw Error('Missing source evidence: ' + file);
  }
  return row;
});
const routeCounts = Object.fromEntries(Object.entries(parent.sourceRouteCounts).sort());
const audit = {
  schemaVersion: 1, asOf: '2026-12-06', assessedSourceRevision: '658b9c96',
  interpretation: 'Supplemental source-stage audit for 16 selected families, not a new provider denominator or installed parity.',
  officialReference: [
    'https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html',
    'https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html'
  ],
  parentRouteCensus: 'docs/datagrip-provider-depth-recheck-135.json',
  existingConnectionContracts: 'docs/datagrip-provider-connection-contracts-20261203.json',
  providerFamilies: 51, sourceRouteCounts: routeCounts,
  existingConnectionGateCells: 357, pairedOriginalAndInstalledAccepted: 0,
  selectedFamilies: rows.length, stages, rows
};
const serialized = JSON.stringify(audit, null, 2) + '\n';
if (process.argv.includes('--write')) {
  fs.writeFileSync(output, serialized);
  process.stdout.write(`Wrote ${path.relative(root, output)}: ${rows.length} families, ${rows.length * stages.length} source-stage cells.\n`);
} else if (process.argv.includes('--check')) {
  if (fs.readFileSync(output, 'utf8') !== serialized) throw Error('Provider stage audit is stale.');
  process.stdout.write(`Verified ${rows.length} families and ${rows.length * stages.length} source-stage cells.\n`);
} else throw Error('Use --write or --check.');
