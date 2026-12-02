import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root = process.cwd();
const cacheRoot = process.env.ROCKETBRAIN_IDEA_AUDIT_CACHE || 'D:/Workspace/Rocketbrain-Reference-Audit-20261202';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
const classificationFile = path.join(root, 'docs/idea-official-topic-classification-20261202.json');
const gapsFile = path.join(root, 'docs/idea-official-gap-triage-20261202.json');
const inventoryFile = path.join(root, 'docs/idea-functional-inventory-20261202.json');
const reviewFile = path.join(root, 'docs/idea-residual-nonui-body-review-20261202.json');
const classification = read(classificationFile);
const gaps = read(gapsFile);
const inventory = read(inventoryFile);
const datagripInventory = read(path.join(root, 'docs/datagrip-functional-inventory-20261202.json'));
if (fs.existsSync(reviewFile) && classification.residualNonuiBodyReview) {
  const prior = read(reviewFile);
  if (prior.entries.length !== 218 || classification.bodyReviewedCount < 969 || gaps.candidates.length < 128) throw new Error('Existing residual review is inconsistent');
  console.log(JSON.stringify({ alreadyApplied: true, reviewed: 218, bodyReviewed: classification.bodyReviewedCount }));
  process.exit(0);
}
const summaries = read(path.join(cacheRoot, 'idea-residual-nonui-summaries.json')).summaries;
const byNumber = new Map(classification.entries.map(entry => [entry.number, entry]));
const selected = summaries.filter(page => !byNumber.get(page.number)?.bodySha256);
if (summaries.length !== 363 || selected.length !== 218 || new Set(selected.map(page => page.number)).size !== 218) throw new Error(`Selection mismatch: ${selected.length}`);
const requirements = new Map([...inventory.rows, ...datagripInventory.rows, ...gaps.candidates].map(row => [row.id, row]));
const overrides = new Map();
function assign(numbers, verdict, relatedIds, reason, condition = null) {
  for (const number of numbers) {
    if (overrides.has(number)) throw new Error(`Duplicate override: ${number}`);
    overrides.set(number, { verdict, relatedIds, reason, condition });
  }
}

// Body-confirmed settings dialogs refine existing actions rather than new commands.
assign([32], 'existing-row', ['IDEA-023'], 'Dependency Analysis Scope is a settings dialog for the existing dependency analysis flow.');
assign([58], 'existing-row', ['IDEA-070', 'IDEA-073'], 'Gradle Run/Debug Configuration details task selection and launch options under build and run configuration.');
assign([59], 'existing-row', ['IDEA-069', 'IDEA-073'], 'Maven Run/Debug Configuration details goal and launch options under build and run configuration.');
assign([64], 'existing-row', ['IDEA-029'], 'Change Class Signature dialog details the existing Change Signature action.');
assign([87, 89], 'existing-row', ['IDEA-032'], 'The member pull-up/push-down dialogs refine the existing inheritance refactoring flow.');
assign([105], 'existing-row', ['IDEA-072'], 'Compiler settings specify excludes, javac options, and validators for the existing build contract.');
assign([209], 'existing-gap-group', ['DG-NEW-DROP-OBJECT'], 'Confirm Drop opens from Database Object Actions/Delete and previews editable DROP with IF EXISTS/CASCADE; the DataGrip gap already records this independent flow.');
assign([330, 336, 362], 'new-candidate', ['IDEA-OFFICIAL-GAP-127'], 'Artifact reference, JAR wizard, and Output Layout refine the dedicated artifact creation/build flow.');
assign([357], 'new-candidate', ['IDEA-OFFICIAL-GAP-127', 'IDEA-120'], 'JavaFX artifact packaging settings belong to artifact creation under the optional JavaFX row.');
assign([359, 375], 'new-candidate', ['IDEA-OFFICIAL-GAP-127'], 'Maven WAR artifact and server-validation tabs refine artifact configuration with project/server conditions.');
assign([397, 398], 'existing-row', ['IDEA-044', 'IDEA-073'], 'Kotlin application/script run configuration pages refine JVM language support and launch configuration.', 'Kotlin bundled plugin must be enabled.');
assign([451], 'plugin-or-edition-condition', ['IDEA-110'], 'Jupyter notebook actions match the baseline row but require installed/enabled Python and Jupyter plugins.', 'Python and Jupyter plugins must both be installed and enabled.');
assign([475], 'plugin-or-edition-condition', [], 'The Swing GUI Designer tutorial documents an independently installed plugin and is cross-evidence for the UI Reference GUI Designer proposal.', 'Swing UI Designer plugin must be installed and enabled.');
assign([520], 'plugin-or-edition-condition', [], 'JPA Buddy FAQ concerns a separately installed third-party plugin, not base JPA support.', 'JPA Buddy plugin must be installed; its panels and troubleshooting are not default IDEA behavior.');
assign([518, 524, 525, 526, 529, 530, 561, 594, 633, 636], 'plugin-or-edition-condition', [], 'These web-service/XML-Java dialogs belong to optional enterprise/JAX-WS tooling; their presence is not proof of base-install support.', 'Confirm the required JAX-WS/Jakarta EE plugin and edition for each dialog before parity testing.');
assign([578, 580, 583, 584], 'existing-row', ['IDEA-068', 'IDEA-073'], 'Application-server run/debug configuration tabs refine the server deployment and launch contracts.');
assign([579], 'existing-row', ['IDEA-047', 'IDEA-073'], 'Groovy run configuration refines Groovy project and launch flows.');
assign([581, 582], 'existing-row', ['IDEA-046', 'IDEA-073'], 'sbt task and Scala REPL run configurations refine Scala and launch flows.');
assign([609], 'existing-row', ['IDEA-051', 'IDEA-053', 'IDEA-055', 'IDEA-057'], 'Spring settings configure context panel, bean completion, Initializr formatting, actuator refresh, and automatic run config.', 'Full Spring support requires Ultimate and relevant bundled plugins.');
assign([628], 'existing-gap-group', ['IDEA-OFFICIAL-GAP-052', 'IDEA-OFFICIAL-GAP-127'], 'Web resource path dialog configures a Web facet and its location inside an artifact.');
assign([671, 672], 'new-candidate', ['IDEA-OFFICIAL-GAP-091'], 'Markdown code style and preview/language settings refine the already recorded Markdown authoring candidate.');
assign([674], 'plugin-or-edition-condition', [], 'The PHP settings reference explicitly requires the separately installed PHP plugin.', 'PHP plugin is not bundled with IntelliJ IDEA.');
assign([677], 'plugin-or-edition-condition', ['IDEA-109'], 'Python assistance fits its baseline row but requires the Python plugin; it is not base IDEA support.', 'Python plugin must be installed and enabled.');
assign([681, 697], 'plugin-or-edition-condition', ['IDEA-OFFICIAL-GAP-092'], 'XSLT run configuration/settings require XPathView + XSLT; XML editing alone does not provide this workflow.', 'XPathView + XSLT is default only under the documented Ultimate condition; otherwise install/enable it.');
assign([741, 742], 'existing-row', ['IDEA-073', 'IDEA-084'], 'JUnit and TestNG run configuration dialogs refine test discovery/execution and launch options.');
assign([1120], 'new-candidate', ['IDEA-OFFICIAL-GAP-128'], 'The separately distributed HTTP Client CLI runs .http files and CI tests outside the in-IDE HTTP Client workflow.', 'Separate CLI distribution; no Ultimate license required. TLS certificate and OAuth2 authorization are documented unsupported in this CLI.');
assign([1121, 1122, 1124, 1125, 1166], 'reference-or-troubleshooting', ['IDEA-102'], 'These syntax/API references and examples refine HTTP response scripts; they are not separate launch flows.');
assign([1209, 1239, 1241], 'existing-row', ['IDEA-035'], 'The toString and Velocity template dialogs refine Java member generation rather than Live Templates or new file templates.');
assign([1228], 'reference-or-troubleshooting', ['IDEA-OFFICIAL-GAP-107'], 'Regex syntax reference supports the existing search-inspection candidate but has no independent action.');
assign([1237], 'reference-or-troubleshooting', ['IDEA-021'], 'Structural search examples refine the existing structural search flow.');

const retainedReason = (entry, page) => {
  const names = entry.relatedIds.map(id => requirements.get(id)?.feature || requirements.get(id)?.workflow || id).join(' / ');
  if (entry.class === 'existing-row') return `Opening and action headings fit the existing requirement(s): ${names}. This pass does not establish installed UI parity.`;
  if (entry.class === 'new-candidate') return `Opening and action headings fit the recorded candidate(s): ${names}. No separate entry/result was identified in this pass.`;
  if (entry.class === 'plugin-or-edition-condition') return `Opening and condition passages place ${page.title} behind an optional plugin, edition, provider, or platform gate; verify exact availability separately.`;
  if (entry.class === 'reference-or-troubleshooting') return `The page supplies reference, settings detail, tutorial, or troubleshooting material; no independent additional action was identified at this screen depth.`;
  return `Opening and action headings fit the recorded gap: ${names}.`;
};
const reviewed = selected.map(page => {
  const prior = byNumber.get(page.number);
  if (!prior || prior.url !== page.url) throw new Error(`Index/cache mismatch: ${page.number}`);
  const body = fs.readFileSync(page.localPath, 'utf8');
  const sha = createHash('sha256').update(body).digest('hex');
  if (sha !== page.sha256) throw new Error(`Body hash mismatch: ${page.number}`);
  const correction = overrides.get(page.number);
  const ids = correction?.relatedIds ?? prior.relatedIds;
  for (const id of ids) if (!requirements.has(id) && !/^(IDEA-GAP-|BOTH-WF-|DG-GAP-|DG-NEW-DROP-OBJECT$|IDEA-OFFICIAL-GAP-12[78]$)/.test(id)) throw new Error(`Unknown ID ${id}`);
  return {
    number: page.number, category: page.category, title: page.title, officialUrl: page.url,
    bodySha256: sha, bodyBytes: page.bytes, previousClass: prior.class, previousRelatedIds: prior.relatedIds,
    verdict: correction?.verdict ?? prior.class, relatedIds: ids,
    decisionReason: correction?.reason ?? retainedReason(prior, page), condition: correction?.condition ?? null,
    evidence: { headings: page.headings.slice(0, 6), procedureCount: page.procedureCount },
    reviewDepth: correction ? 'official-body-selected-actions-and-conditions' : 'official-body-headings-opening-and-conditions',
    directInstalledObservation: false, rocketbrainParityVerified: false,
    uncertainty: 'Public documentation body screen only. Menu presence, project-specific enablement, dialog behavior, and Rocketbrain parity need direct observation.'
  };
});
if (reviewed.length !== 218 || overrides.size !== reviewed.filter(row => overrides.has(row.number)).length) throw new Error('Override coverage mismatch');
const review = { schemaVersion: 1, asOf: '2026-12-02', sourceIndex: classification.sourceIndex,
  method: 'All 218 remaining non-UI title-level pages were SHA-checked and screened through headings, opening, and condition passages; explicit corrections received selected action/setting passage review. This is not a procedure-by-procedure installed UI audit.',
  selectedBodyCount: 218, explicitCorrections: overrides.size,
  directInstalledObservationCount: 0, rocketbrainParityVerifiedCount: 0,
  verdictCounts: Object.fromEntries([...new Set(reviewed.map(row => row.verdict))].sort().map(value => [value, reviewed.filter(row => row.verdict === value).length])),
  crossBatchCorrections: [{ number: 329, title: 'Artifacts', officialUrl: byNumber.get(329).url,
    priorClass: byNumber.get(329).class, priorRelatedIds: byNumber.get(329).relatedIds,
    verdict: 'new-candidate', relatedIds: ['IDEA-OFFICIAL-GAP-127'],
    decisionReason: 'Its Project Structure > Artifacts wizard, Build Artifacts action, run-config integration, and output are separate from application-server deployment.',
    directInstalledObservation: false, rocketbrainParityVerified: false }],
  entries: reviewed };
write(reviewFile, review);
const patched = structuredClone(classification);
patched.schemaVersion = 6;
patched.residualNonuiBodyReview = 'docs/idea-residual-nonui-body-review-20261202.json';
patched.residualNonuiBodyReviewedCount = 218;
patched.bodyReviewedCount = 969;
patched.scope = 'All 27 categories and 1244 official 2026.3 topic titles; 969 public page bodies screened, 275 UI Reference pages still title-level';
patched.classificationNote += ' All 218 remaining non-UI title-level pages were screened from official bodies. The 275 remaining title-level pages are UI Reference; directly installed UI observation is still zero.';
const reviewedByNumber = new Map(reviewed.map(row => [row.number, row]));
patched.entries = patched.entries.map(entry => {
  if (entry.number === 329) return { ...entry, class: 'new-candidate', relatedIds: ['IDEA-OFFICIAL-GAP-127'],
    basis: review.crossBatchCorrections[0].decisionReason, correctionKind: 'cross-batch-artifact-relink' };
  const row = reviewedByNumber.get(entry.number);
  return row ? { ...entry, class: row.verdict, relatedIds: row.relatedIds, basis: row.decisionReason,
    depth: row.reviewDepth, bodySha256: row.bodySha256, condition: row.condition,
    correctionKind: overrides.has(row.number) ? 'explicit-residual-body-recheck' : 'retained-after-residual-body-screen' } : entry;
});
patched.classCounts = Object.fromEntries([...new Set(patched.entries.map(entry => entry.class))].sort().map(value => [value, patched.entries.filter(entry => entry.class === value).length]));
patched.categoryCounts = [...new Set(patched.entries.map(entry => entry.category))].map(category => ({
  category, count: patched.entries.filter(entry => entry.category === category).length,
  classes: Object.fromEntries([...new Set(patched.entries.filter(entry => entry.category === category).map(entry => entry.class))].sort().map(value => [value, patched.entries.filter(entry => entry.category === category && entry.class === value).length]))
}));
if (patched.entries.length !== 1244 || Object.values(patched.classCounts).reduce((a, b) => a + b, 0) !== 1244) throw new Error('Classification cardinality');
write(classificationFile, patched);

const specifications = [
  [127, 'P1', 'JAR·WAR 등 Artifact 구성과 빌드', ['IDEA-068', 'IDEA-072', 'IDEA-073'],
    '프로젝트 구조의 산출물 조립·Build Artifacts 명령·생성 파일은 서버 배포나 일반 증분 컴파일과 구분한다. JavaFX·WAR·서버 Validation은 조건부 변형이다.',
    ['File > Project Structure > Artifacts에서 JAR from modules with dependencies, 시작 클래스, manifest, 출력 레이아웃을 설정한다.',
      'Build > Build Artifacts에서 Build/Rebuild/Clean과 오류 결과 및 생성된 JAR/WAR 내용을 확인한다.',
      'Run 구성의 Before Launch Build Artifacts, JAR 실행, 저장·재열기·취소를 확인한다.']],
  [128, 'P2', 'HTTP Client CLI로 .http 요청·테스트 실행', ['IDEA-102', 'IDEA-OFFICIAL-GAP-061'],
    '별도 배포 CLI는 IDE 플러그인과 실행·결과·CI 진입이 다르다. 공식 문서상 CLI는 Ultimate가 불필요하고 SSL 인증서 설정과 OAuth2 인증이 미지원이다.',
    ['CLI 또는 컨테이너에서 .http 파일을 실행하고 환경·비밀 변수 선택을 확인한다.',
      '요청·응답·테스트 상태·출력 레벨·응답 파일과 실패 종료 코드를 확인한다.',
      'IDE HTTP Client와 결과를 대조하고 공식 미지원 SSL/OAuth2 상황의 안내를 확인한다.']]
];
for (const [n, priority, workflow, relatedRows, conditions, acceptanceCheckpoints] of specifications) {
  const id = `IDEA-OFFICIAL-GAP-${n}`;
  if (gaps.candidates.some(row => row.id === id)) throw new Error(`Duplicate candidate ${id}`);
  const pageNumbers = n === 127 ? [329, 330, 336, 362, 357, 359, 375] : [1120];
  gaps.candidates.push({ id, workflow, priority, officialUrls: pageNumbers.map(number => byNumber.get(number).url), relatedRows,
    whySeparate: n === 127 ? review.crossBatchCorrections[0].decisionReason : reviewedByNumber.get(1120).decisionReason,
    conditions, acceptanceCheckpoints, reviewEvidence: 'official-2026.3-page-body',
    directInstalledObservation: false, rocketbrainParityVerified: false });
}
gaps.schemaVersion = Math.max(gaps.schemaVersion || 1, 5);
gaps.residualNonuiBodyReview = 'docs/idea-residual-nonui-body-review-20261202.json';
gaps.residualNonuiBodyReviewedCount = 218;
gaps.deduplication.candidateRecords = gaps.candidates.length;
gaps.deduplication.independentFlowGroupsAmongRecords += 2;
gaps.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements += 2;
gaps.deduplication.residualNonuiPass = { newGroups: 2, note: 'Artifact assembly and external HTTP Client CLI have distinct entry/results; the common Confirm Drop page is deduplicated to DG-NEW-DROP-OBJECT.' };
gaps.notYetScreenedDeeply = '275 UI Reference pages remain at title-level in this central classification. Their official bodies are being reviewed in a separate ledger; all 969 non-UI and previously selected bodies were screened, but not all procedures were deeply checked.';
write(gapsFile, gaps);

for (const [id, note, checkpoints] of [
  ['IDEA-068', 'Artifacts page was historically overlinked to server deployment. JAR/WAR artifact assembly is now independent candidate 127; server deployment remains this row.', ['Check deployable artifact selection and server publish separately from Build Artifacts.']],
  ['IDEA-073', 'Maven/Gradle/JUnit/TestNG/application configurations and Before Launch Build Artifacts are explicit official subflows.', ['Choose configuration type and compare per-type options, environment, logs, before-launch tasks, and persistence.']],
  ['IDEA-102', 'In-IDE HTTP Client and separately distributed HTTP Client CLI have distinct entry and result contracts.', ['Keep editor gutter/tool-window execution separate from CLI/CI invocation and unsupported SSL/OAuth2 options.']]
]) {
  const row = inventory.rows.find(value => value.id === id);
  row.official2026_3ResidualBodyReview = { sourceReview: 'docs/idea-residual-nonui-body-review-20261202.json', note,
    acceptanceCheckpoints: checkpoints, directInstalledObservation: false, rocketbrainParityVerified: false };
}
write(inventoryFile, inventory);
console.log(JSON.stringify({ reviewed: 218, corrections: overrides.size, verdictCounts: review.verdictCounts,
  classCounts: patched.classCounts, bodyReviewed: patched.bodyReviewedCount, titleLevelRemaining: 1244 - patched.bodyReviewedCount,
  candidates: gaps.candidates.length, independentGroups: gaps.deduplication.independentFlowGroupsAmongRecords,
  netNewGroups: gaps.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements }, null, 2));
