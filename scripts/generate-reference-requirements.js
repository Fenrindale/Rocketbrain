'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const load = (relativePath) => JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8'));
const initial = load('research/feature-matrix/feature-matrix.json');
const current = load('docs/feature-status.json');

assert.equal(initial.features.length, current.rows.length, 'initial/current row counts differ');
assert.equal(current.rows.length, current.total, 'current declared total differs');

const currentById = new Map(current.rows.map((row) => [row.id, row]));
assert.equal(currentById.size, current.rows.length, 'duplicate current IDs');
assert.equal(new Set(initial.features.map((row) => row.id)).size, initial.features.length, 'duplicate initial IDs');

const sourceAdditions = {
  'IDEA-001': '빈 Java 창의 Home·최근 프로젝트와 첫 실행 설정 선택 화면을 연결했다. 0.28.0 격리 설치본에서 Home Import가 네이티브 선택창을 여는 것을 확인했다.',
  'IDEA-003': 'Edit > Find에서 현재 파일·프로젝트 찾기/바꾸기 명령을 연결했다. 결과창과 팝업 동등성은 미판정이다.',
  'IDEA-042': 'Maven·Gradle·Eclipse 및 일반 Java 소스 폴더 가져오기와 모듈 검토를 연결했다. 0.28.0 격리 설치본에서 Project 우클릭→Import→네이티브 검토 승인 뒤 Spring Maven 4개·Gradle 2개 구성요소를 JDT가 보고했다.',
  'DG-001': '0.28.0 격리 설치본에서 MySQL 데이터 소스의 Test Connection·Save and Connect·탐색기·SQL 콘솔을 실제 MySQL 8.4.13에서 확인했다.',
  'DG-002': '0.28.0 격리 설치본에서 MariaDB 데이터 소스의 Test Connection·Save and Connect·탐색기·SQL 콘솔을 실제 MariaDB 11.4.8에서 확인했다.',
  'DG-044': '0.28.0 격리 설치본에서 MySQL·MariaDB SQL 콘솔의 Ctrl+Enter가 현재 SQL을 실행하고 결과 행을 표시했다.',
  'DG-048': '0.28.0 격리 설치본에서 두 DB의 그리드 변경을 Apply·Commit하고 별도 SQL 클라이언트에서 저장 값을 다시 읽었다.',
  'DG-062': '0.28.0 격리 설치본에서 두 DB의 결과 그리드를 편집하고 Stage·Review SQL·Apply·Commit 경로를 눌렀다. 원본 DataGrip 팝업과 전체 화면 동등성은 미판정이다.',
  'DG-063': '0.28.0 격리 설치본에서 두 DB의 Stage와 Review SQL을 누른 뒤 Apply·Commit했으며, 독립 클라이언트로 저장 결과를 확인했다.',
  'DG-023': '선택한 MySQL/MariaDB 테이블·뷰의 SQL Scripts > SQL Generator에서 원본 DDL 또는 검토된 재생 SQL을 열고 복사·저장하도록 연결했다.',
  'DG-045': 'Run 메뉴·SQL 파일 우클릭·DB 탐색기의 SQL Scripts에서 검토 후 SQL 스크립트 실행 경로를 연결했다.',
  'DG-061': '검색어·일치 방식·열·대소문자·DB 범위를 한 화면에서 입력하고 FULLTEXT 인덱스 경로를 선택하도록 연결했다. 원본 팝업 구조와 검색 결과의 행 이동은 미판정이다.',
  'DG-067': 'Files와 편집기에서 CSV·TSV를 Edit as Table로 열어 제한된 범위의 셀 편집·안전한 저장을 제공한다. XLSX는 읽기 전용이다.',
  'DG-072': 'CSV·TSV·XLSX 파일을 DB 가져오기 없이 표로 여는 별도 Data 화면을 연결했다. 파일 표와 DB Import는 독립 흐름이다.',
  'DG-085': 'SQL Generator의 원본 DDL·선택 객체 재생 SQL 검토 경로를 추가했다. 전체 생성 옵션은 미구현이다.',
  'DG-094': 'DataGrip 프로젝트 새로 만들기·열기·최근·폴더 첨부와 Files의 루트·스크래치·현재 콘솔 목록을 소스에 연결했다.',
  'DG-095': 'DB 기본 배치의 오른쪽 별도 OUTLINE 탭을 제거하고 새 프로필의 Database Output 첫 높이를 조정했다. DB 기본 오른쪽에는 Files만 보이는 것을 0.28.0 설치본에서 확인했다. 전체 배치 동등성은 미판정이다.',
  'DG-096': '0.28.0 격리 설치본에서 두 DB의 Ctrl+Alt+Shift+F 전체 행 검색을 열고 실제 서버 값을 찾았다. 원본 검색 팝업의 동등성은 미판정이다.',
  'DG-096': '한 화면의 검색 옵션과 선택한 DB 탐색기 객체의 현재 연결 검증을 연결했다. 원본 팝업·결과 도구창 동등성은 미판정이다.',
};

const rows = initial.features.map((reference) => {
  const historical = currentById.get(reference.id);
  assert.ok(historical, `missing current row: ${reference.id}`);
  assert.equal(reference.product, historical.product, `product differs: ${reference.id}`);
  assert.ok(reference.jbSource?.url, `missing reference source: ${reference.id}`);
  assert.ok(reference.jbBehavior, `missing reference behavior: ${reference.id}`);
  assert.ok(reference.acceptance, `missing historical acceptance: ${reference.id}`);
  const installedObservation = historical.installedObservation0280 ?? historical.installedObservation0270;
  return {
    id: reference.id,
    product: reference.product,
    category: reference.category,
    feature: reference.id === 'DG-075' ? 'table·view·materialized view·query result 데이터 차이 보기' : reference.feature,
    ...(reference.id === 'DG-075' ? { historicalInventoryFeature: reference.feature } : {}),
    priority: reference.priority,
    referenceSource: { title: reference.jbSource.title, url: reference.jbSource.url },
    confidence: reference.confidence,
    officialSourceRecheckThisRound: reference.confidence === '미확인'
      ? '2026-12-01-page-accessible-installed-feature-and-plugin-state-unverified'
      : 'not-rechecked-row-by-row',
    referenceBehavior: reference.jbBehavior,
    acceptance: reference.id === 'DG-075'
      ? '테이블·뷰·materialized view 출력 및 두 쿼리 결과의 차이를 비교하고 허용오차·열 삽입 감지·페이지 제한에 따른 차이 표시를 확인한다. 생성 sync SQL은 Rocketbrain 별도 기능으로 판정한다.'
      : reference.acceptance,
    ...(reference.id === 'DG-075' ? { historicalAcceptance: reference.acceptance } : {}),
    acceptanceOrigin: reference.id === 'DG-075' ? '2026-12-01-official-reference-scope-correction' : 'historical-feature-matrix-draft',
    workflowAcceptanceReview: 'pending',
    referenceDirectInteractionObservation: 'not-assessed',
    rocketbrainDirectInteractionObservation: installedObservation
      ? `desktop-${historical.installedObservation0280 ? '0.28.0' : '0.27.0'}-partial-installed-interaction` : 'not-assessed',
    ...(installedObservation ? {
      rocketbrainDirectInteractionEvidence: installedObservation.evidence,
      rocketbrainDirectInteractionScope: installedObservation.scope,
    } : {}),
    parityAssessmentThisRound: 'not-assessed',
    currentHistoricalStatus: historical.status,
    currentHistoricalScope: historical.scope,
    ...(sourceAdditions[reference.id] ? { currentSourceAddition: sourceAdditions[reference.id] } : {}),
    currentHistoricalVerification: {
      state: historical.verification?.state ?? null,
      originalProductParityVerified: historical.verification?.originalProductParityVerified === true,
    },
    ...(reference.id === 'DG-075' ? {
      referenceScopeCorrection: '현행 DataGrip 공식 설명은 테이블·뷰·materialized view 출력과 쿼리 결과 두 개의 차이 보기를 각각 설명한다. 기존 제목의 sync와 생성 sync SQL은 두 출처에서 확인되지 않으며 Rocketbrain 추가 기능과 구분한다.',
      correctedReferenceSources: [
        'https://www.jetbrains.com/help/datagrip/compare-data.html',
        'https://www.jetbrains.com/help/datagrip/viewing-query-results.html',
      ],
    } : {}),
  };
});

assert.equal(rows.length, current.total, 'output row count differs');
const count = (values) => values.reduce((out, value) => {
  out[value] = (out[value] ?? 0) + 1;
  return out;
}, {});
const parityVerified = rows.filter((row) => row.currentHistoricalVerification.originalProductParityVerified).length;
const supplementalRequirements = [
  {
    id: 'BOTH-WF-FIND-REPLACE-001',
    product: 'IntelliJ IDEA and DataGrip',
    kind: 'missing-everyday-workflow',
    priority: 'P0',
    feature: '편집기와 프로젝트 전체의 일반 텍스트 찾기·바꾸기',
    relatedHistoricalRows: ['IDEA-003', 'DG-038', 'DG-061'],
    referenceSources: {
      idea: 'https://www.jetbrains.com/help/idea/finding-and-replacing-text-in-project.html',
      datagrip: 'https://www.jetbrains.com/help/datagrip/finding-and-replacing-text-in-project.html',
    },
    requirement: 'Edit 메뉴와 Ctrl+F/Ctrl+R/Ctrl+Shift+F/Ctrl+Shift+R에서 파일·프로젝트 찾기와 바꾸기를 열고 범위·정규식·대소문자·미리보기·Find 도구창·적용/취소/Undo·포커스를 검증한다. DataGrip의 그리드 Ctrl+F는 편집기 찾기와 분리한다.',
    directReferenceInteractionObservation: 'not-assessed',
    rocketbrainParityAssessmentThisRound: 'not-assessed',
  },
  {
    id: 'BOTH-WF-BOOKMARKS-001',
    product: 'IntelliJ IDEA and DataGrip',
    kind: 'missing-everyday-workflow',
    priority: 'P1',
    feature: '줄·파일·탭 북마크와 Bookmarks 도구창',
    relatedHistoricalRows: ['IDEA-001', 'IDEA-002', 'DG-094', 'DG-095'],
    referenceSources: {
      idea: 'https://www.jetbrains.com/help/idea/bookmarks.html',
      datagrip: 'https://www.jetbrains.com/help/datagrip/bookmarks.html',
    },
    requirement: '편집기 gutter·파일 트리·탭의 F11/Ctrl+F11, Edit와 View > Tool Windows > Bookmarks, Shift+F11 팝업에서 생성·이동·삭제·목록·mnemonic 충돌·프로젝트/브랜치 전환 뒤 상태를 검증한다.',
    directReferenceInteractionObservation: 'not-assessed',
    rocketbrainParityAssessmentThisRound: 'not-assessed',
  },
  {
    id: 'BOTH-WF-FIRST-RUN-001',
    product: 'IntelliJ IDEA and DataGrip',
    kind: 'missing-user-workflow',
    priority: 'P0',
    feature: '새 사용자 첫 실행의 설정 가져오기와 건너뛰기',
    relatedHistoricalRows: ['IDEA-001', 'IDEA-112', 'DG-094', 'DG-095'],
    referenceSource: 'https://www.jetbrains.com/help/idea/how-to-move-to-intellij-idea-from-vs-code.html',
    requirement: '독립 새 프로필의 Import Settings에서 JetBrains IDEs·Visual Studio Code·Skip Import·Other Options 진입을 보여 주고 선택·취소·완료 후 첫 Home/Database 화면으로 연결한다.',
    directReferenceVisualEvidence: ['ev_72314f6a40d80f611c14b31652e3626e5930337deb3e41013b7bb2f337ca9de2', 'ev_f8fcd18ab6058d873c51ea06c658c675cc99e6986f1a87b39e4b46d052be735b', 'ev_e3e3915e63236b73055ff3029ea22ca476814d231bae284996e514098fa4fcd1', 'ev_802618f85c377b87a3abf2072daf4fdd02024d24aabe3514b86e90d15ccaeeb0'],
    directReferenceInteractionObservation: 'not-assessed',
    rocketbrainDirectInteractionObservation: 'desktop-0.27.0-skip-and-vscode-editor-import-observed',
    rocketbrainDirectInteractionEvidence: 'docs/desktop-0270-installed-verification-20261201.md',
    rocketbrainParityAssessmentThisRound: 'not-assessed',
  },
  {
    id: 'IDEA-WF-IMPORT-001',
    product: 'IntelliJ IDEA',
    kind: 'missing-user-workflow',
    priority: 'P0',
    feature: '프로젝트 열기·가져오기·생성·복제의 전체 사용자 흐름',
    relatedHistoricalRows: ['IDEA-001', 'IDEA-002', 'IDEA-042', 'IDEA-051', 'IDEA-069', 'IDEA-070', 'IDEA-071', 'IDEA-118'],
    referenceSource: 'https://www.jetbrains.com/help/idea/import-project-or-module-wizard.html',
    requirement: 'Home/File에서 시작해 프로젝트 선택, 모델 후보, 창 선택, 신뢰, JDK, 첫 빌드 동기화와 완료 화면까지 단계별로 판정한다.',
    detailedChecklist: 'docs/idea-project-import-audit-20261201.md',
    directReferenceInteractionObservation: 'not-assessed',
    rocketbrainDirectInteractionObservation: 'desktop-0.28.0-maven-gradle-import-observed',
    rocketbrainDirectInteractionEvidence: 'docs/desktop-0280-installed-verification-20261202.md',
    rocketbrainParityAssessmentThisRound: 'not-assessed',
  },
  {
    id: 'DG-FN-ORACLE-DEBUG-001',
    product: 'DataGrip',
    kind: 'missing-feature-topic',
    priority: 'P1',
    feature: 'Oracle PL/SQL 디버깅 사용자 흐름',
    relatedHistoricalRows: [],
    referenceSource: 'https://www.jetbrains.com/help/datagrip/debugging-code.html',
    requirement: 'Oracle 루틴·트리거를 디버그 옵션으로 컴파일하고, 중단점·Step·식 평가·Watch·Debug 도구창과 권한·오류 상태를 판정한다. 다른 DBMS에 같은 지원을 가정하지 않는다.',
    detailedChecklist: 'docs/reference-datagrip-audit-20261201.md',
    directReferenceInteractionObservation: 'not-assessed',
    rocketbrainParityAssessmentThisRound: 'not-assessed',
  },
  {
    id: 'DG-WF-PROJECT-001',
    product: 'DataGrip',
    kind: 'under-specified-user-workflow',
    priority: 'P0',
    feature: '프로젝트 생성·열기·최근 프로젝트·디렉터리 연결과 Files 흐름',
    relatedHistoricalRows: ['DG-094', 'DG-095'],
    referenceSource: 'https://www.jetbrains.com/help/datagrip/create-open-and-move-projects.html',
    requirement: '프로젝트 위젯과 File 메뉴에서 새 프로젝트·열기·최근 항목을 시작하고 Attach/New Window/This Window 분기, Files의 연결된 디렉터리·Scratch·Consoles와 재열기 상태를 판정한다.',
    detailedChecklist: 'docs/reference-datagrip-audit-20261201.md',
    directReferenceInteractionObservation: 'not-assessed',
    rocketbrainDirectInteractionObservation: 'desktop-0.27.0-files-entry-observed',
    rocketbrainDirectInteractionEvidence: 'docs/desktop-0270-installed-verification-20261201.md',
    rocketbrainParityAssessmentThisRound: 'not-assessed',
  },
];

const currentSourceProgress = {
  'BOTH-WF-FIND-REPLACE-001': { state: 'partial-source-wired', evidence: ['desktop/workbench/rocketbrainTitlebar.ts', 'desktop/keyboard-defaults.cjs', 'test/desktop-workbench.test.js'] },
  'BOTH-WF-BOOKMARKS-001': { state: 'partial-source-wired', evidence: ['src/bookmarks-vscode.js', 'package.json', 'test/desktop-bookmarks.test.js'] },
  'BOTH-WF-FIRST-RUN-001': { state: 'partial-source-wired', evidence: ['desktop/workbench/rocketbrainTitlebar.ts', 'desktop/workbench/rocketbrainWorkbench.css', 'src/desktop-settings-import.js', 'test/desktop-workbench.test.js', 'test/desktop-settings-import.test.js'] },
  'IDEA-WF-IMPORT-001': { state: 'partial-source-wired', evidence: ['src/java/project-import-vscode.js', 'src/java/workbench.js', 'src/java/project-import.test.js'] },
  'DG-FN-ORACLE-DEBUG-001': { state: 'partial-existing-source-unit-verified-live-unverified', evidence: ['src/db/oracle-debug/probe-workbench.js', 'test/oracle-probe-workbench.test.js', 'test/oracle-probe-session.test.js', 'test/oracle-probe-live.test.js'] },
  'DG-WF-PROJECT-001': { state: 'partial-source-wired', evidence: ['src/db/datagrip-projects-vscode.js', 'src/db/datagrip-files-vscode.js', 'desktop/workbench/rocketbrainTitlebar.ts', 'test/datagrip-projects-vscode.test.js', 'test/datagrip-files-vscode.test.js'] },
};
for (const requirement of supplementalRequirements) {
  requirement.currentSourceProgress = currentSourceProgress[requirement.id];
}

const payload = {
  schemaVersion: 1,
  asOf: current.asOf,
  purpose: 'Reference and requirement register with bounded source progress; not a product parity score.',
  method: 'Joined all initial reference rows to current historical feature rows by ID. Bounded 0.27.0 and 0.28.0 installed interactions are separate from source progress and reference-product parity.',
  sources: {
    reference: 'research/feature-matrix/feature-matrix.json',
    historicalStatus: 'docs/feature-status.json',
    gapAudit: 'docs/reference-matrix-gap-audit-20261201.md',
  },
  summary: {
    total: rows.length,
    products: count(rows.map((row) => row.product)),
    referenceConfidence: count(rows.map((row) => row.confidence)),
    historicallyUnconfirmedOfficialPagesReopened: rows.filter((row) => row.officialSourceRecheckThisRound.startsWith('2026-12-01')).length,
    historicalImplementationStatus: count(rows.map((row) => row.currentHistoricalStatus)),
    historicalOriginalProductParityVerified: parityVerified,
    referenceDirectInteractionNotAssessedThisRound: rows.filter((row) => row.referenceDirectInteractionObservation === 'not-assessed').length,
    rocketbrainDirectInteractionNotAssessedThisRound: rows.filter((row) => row.rocketbrainDirectInteractionObservation === 'not-assessed').length,
    workflowAcceptancePendingReview: rows.filter((row) => row.workflowAcceptanceReview === 'pending').length,
    supplementalRequirementsOutsideHistoricalRows: supplementalRequirements.length,
    rocketbrainDirectInteractionPartiallyObservedThisRound: rows.filter((row) => /desktop-0\.(?:27|28)\.0-partial-installed-interaction/.test(row.rocketbrainDirectInteractionObservation)).length,
    note: 'Historical implementation counts and zero verified full-product parity are inherited records. Bounded 0.27.0 and 0.28.0 installed interactions do not establish a complete original-product workflow.',
  },
  rows,
  supplementalRequirements,
};

const destination = path.join(root, 'docs/reference-requirements-20261201.json');
fs.writeFileSync(destination, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
console.log(`Wrote ${rows.length} requirements to ${path.relative(root, destination)}`);
