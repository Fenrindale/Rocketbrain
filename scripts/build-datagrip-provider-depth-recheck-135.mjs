import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { providers } = require('../src/db/data-source-provider-catalog.js');
const contracts = require('../docs/datagrip-provider-connection-contracts-20261203.json').contracts;
const menu = require('../docs/datagrip-provider-menu-overlay-20261203.json');
const source = file => readFileSync(join(root, file), 'utf8');
const outputJson = 'docs/datagrip-provider-depth-recheck-135.json';
const outputMarkdown = 'docs/datagrip-provider-depth-recheck-135.md';

const adapterFiles = {
  mysql: 'src/db/mysql.js', mariadb: 'src/db/mysql.js',
  postgresql: 'src/db/jdbc-vscode.js', sqlite: 'src/db/sqlite-dialog-adapter.js',
  duckdb: 'src/db/duckdb-dialog-adapter.js', sqlserver: 'src/db/sqlserver-dialog-adapter.js',
  oracle: 'src/db/oracle-dialog-adapter.js', h2: 'src/db/h2-dialog-adapter.js',
  hsqldb: 'src/db/hsqldb-dialog-adapter.js', derby: 'src/db/derby-dialog-adapter.js',
  cockroach: 'src/db/cockroach-dialog-adapter.js', firebird: 'src/db/firebird-dialog-adapter.js',
};
const sourceLimits = {
  mysql: 'Bounded central MySQL-family connection, explorer, SQL and supported-table editing.',
  mariadb: 'Bounded central MySQL-family connection, explorer, SQL and supported-table editing.',
  postgresql: 'Approved local JDBC JAR, bounded catalog and conditional cell editing.',
  sqlite: 'Local SQLite file, bounded catalog and conditional cell editing.',
  duckdb: 'Bounded DuckDB CLI/file flow and read-only result.',
  sqlserver: 'Approved JDBC JAR, bounded default connection and read-only result.',
  oracle: 'Approved JDBC JAR, bounded connection and read-only result.',
  h2: 'Bounded H2 JDBC mode and read-only result.',
  hsqldb: 'Bounded HSQLDB JDBC mode and read-only result.',
  derby: 'Bounded existing Derby Embedded file and read-only result.',
  cockroach: 'Bounded CockroachDB default JDBC mode and read-only result.',
  firebird: 'Bounded Firebird Basic JDBC connection, metadata and read-only result.',
};

assert.equal(providers.length, 51);
assert.equal(contracts.length, 51);
assert.equal(new Set(providers.map(provider => provider.name)).size, 51);
assert.equal(new Set(contracts.map(contract => contract.provider)).size, 51);
const contractByName = new Map(contracts.map(contract => [contract.provider, contract]));
const menuByContract = new Map();
for (const entry of [...menu.entries, ...menu.otherEntries]) {
  if (!entry.familyId) continue;
  if (!menuByContract.has(entry.familyId)) menuByContract.set(entry.familyId, []);
  menuByContract.get(entry.familyId).push(entry.menuLabel);
}
assert.match(source('desktop/workbench/rocketbrainTitlebar.ts'),
  /provider\.rocketbrainDialogStatus !== 'user-jdbc-entry'/u,
  'The central Add list must allow the bounded Basic user-driver path.');
assert.match(source('src/db/data-source-dialog-session.js'), /userJdbcEntryAvailable\(provider/u);

const rows = providers.map(provider => {
  const contract = contractByName.get(provider.name);
  assert.ok(contract, `Missing official connection contract for ${provider.name}`);
  let route, scope, evidence;
  if (provider.dialogAdapter) {
    route = 'bounded-central';
    scope = sourceLimits[provider.dialogAdapter];
    const adapter = adapterFiles[provider.dialogAdapter];
    assert.ok(scope && adapter && existsSync(join(root, adapter)), provider.name);
    evidence = ['src/db/data-source-provider-catalog.js', 'src/db/data-source-dialog-session.js',
      'src/db/connection-profiles-vscode.js', 'desktop/workbench/rocketbrainTitlebar.ts', adapter];
  } else if (provider.name === 'MongoDB') {
    route = 'separate-only';
    scope = 'Separate MongoDB setup; the central dialog does not own its Test and Apply.';
    evidence = ['src/db/data-source-provider-catalog.js', 'src/db/mongodb-vscode.js',
      'desktop/workbench/rocketbrainTitlebar.ts'];
  } else if (provider.referenceTier === 'basic') {
    route = 'generic-user-jdbc-entry';
    scope = 'Named Basic entry opens local JAR/Class and JDBC URL setup; no provider-specific adapter or full contract.';
    evidence = ['src/db/data-source-provider-catalog.js', 'src/db/custom-driver-dialog-adapter.js',
      'src/db/custom-jdbc-source-adapter.js', 'src/db/data-source-dialog-session.js',
      'desktop/workbench/rocketbrainTitlebar.ts'];
  } else {
    route = 'named-setup-unavailable';
    scope = 'The named provider is catalogued, but its own connection setup is unavailable.';
    evidence = ['src/db/data-source-provider-catalog.js', 'src/db/data-source-dialog-session.js',
      'desktop/workbench/rocketbrainTitlebar.ts'];
  }
  for (const file of evidence) assert.ok(existsSync(join(root, file)), `${provider.name}: ${file}`);
  return {
    id: provider.id, connectionContractId: contract.id, name: provider.name,
    referenceTier: provider.referenceTier, referenceMenuLabels: menuByContract.get(contract.id) || [],
    sourceRoute: route, adapterKey: provider.dialogAdapter, sourceScope: scope, sourceEvidence: evidence,
    namedProviderContractComplete: false, currentInstalledPairedConnectionGates: 0,
    nextInstalledCheck: contract.gates.entryPoint.requirement,
  };
});
const counts = Object.fromEntries(['bounded-central', 'separate-only', 'generic-user-jdbc-entry',
  'named-setup-unavailable'].map(route => [route, rows.filter(row => row.sourceRoute === route).length]));
assert.deepEqual(counts, {
  'bounded-central': 12, 'separate-only': 1,
  'generic-user-jdbc-entry': 21, 'named-setup-unavailable': 17,
});
assert.equal(rows.filter(row => row.referenceTier === 'complete').length, 29);
assert.equal(rows.filter(row => row.referenceTier === 'basic').length, 22);
assert.equal(rows.filter(row => row.name === 'Microsoft SQL Server LocalDB')[0].sourceRoute,
  'named-setup-unavailable');
assert.equal(rows.filter(row => row.name === 'Firebird')[0].sourceRoute, 'bounded-central');

const result = {
  schemaVersion: 1, asOf: '2026-12-06',
  interpretation: 'Source route census, not full provider support or installed/reference parity. A generic local JDBC driver is not a named provider adapter.',
  officialReference: ['https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html',
    'https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html'],
  inputs: ['src/db/data-source-provider-catalog.js',
    'docs/datagrip-provider-connection-contracts-20261203.json',
    'docs/datagrip-provider-menu-overlay-20261203.json'],
  providerFamilies: 51, referenceCompleteFamilies: 29, referenceBasicFamilies: 22,
  sourceRouteCounts: counts, currentInstalledPairedConnectionGates: 0,
  requiredInstalledPairedConnectionGates: 357, rows,
};
const json = JSON.stringify(result, null, 2) + '\n';
const table = rows.map(row =>
  `| ${row.connectionContractId} | ${row.name} | ${row.referenceTier} | ${row.sourceRoute} | 0/7 |`).join('\n');
const md = `# DataGrip 공급자 소스 경로 재대조 (0.135)\n\n` +
  `2026-12-06. [공식 Data Sources and Drivers](${result.officialReference[0]})의 Complete 29계열과 ` +
  `[Basic 22계열](${result.officialReference[1]})을 현재 Rocketbrain 소스의 연결 진입과 대조했다. ` +
  `원본·설치본 동일 입력 공급자 관문은 **0/357**이다. 메뉴 표시는 연결·탐색·SQL·그리드 성공 근거가 아니다.\n\n` +
  `- 전용 중앙 진입 **12계열**. 이 수치는 각 계열의 제한된 소스 경로만 뜻한다.\n` +
  `- 별도 설정 진입 **1계열**(MongoDB). 중앙 Test/Apply 흐름과 분리돼 있다.\n` +
  `- Basic 공급자의 로컬 사용자 JDBC 설정 진입 **21계열**. JAR·Class·URL을 사용하며 해당 공급자의 전용 어댑터나 완전 지원을 뜻하지 않는다.\n` +
  `- 이름별 설정 경로가 없는 Complete 공급자 **17계열**. 이 가운데 P0인 Microsoft SQL Server LocalDB가 포함된다.\n\n` +
  `Data Sources and Drivers의 Add 목록에서 Basic 공급자를 선택하는 경로는 ` +
  `0.135 소스에서 활성화했다. 사용자 드라이버가 없는 경우 이 경로는 설정 준비에 그치며 ` +
  `연결 성공으로 세지 않는다. 각 행의 소스 파일과 다음 설치본 입력은 ` +
  `[JSON 원장](${outputJson.split('/').at(-1)})에 있다.\n\n` +
  `| 계약 | 공급자 | 원본 등급 | 현재 소스 경로 | 쌍 수락 |\n| --- | --- | --- | --- | --- |\n` +
  table + '\n\n' +
  `다음 우선순위는 MySQL·MariaDB의 기존 전용 흐름을 원본과 설치본에서 같은 입력으로 검사하고, ` +
  `P0 LocalDB의 부재를 별도 구현 요구사항으로 다루는 것이다. Basic 21계열의 사용자 JDBC 진입은 ` +
  `각 공급자의 필드·인증·드라이버·SQL·탐색·그리드 계약을 대체하지 않는다.\n`;

for (const [file, content] of [[outputJson, json], [outputMarkdown, md]]) {
  if (process.argv.includes('--check')) {
    assert.equal(readFileSync(join(root, file), 'utf8'), content, `${file} is stale`);
  } else writeFileSync(join(root, file), content);
}
console.log(`DataGrip provider source routes: ${JSON.stringify(counts)}, paired 0/357.`);
