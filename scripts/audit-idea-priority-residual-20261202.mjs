import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root = process.cwd();
const cacheRoot = process.env.ROCKETBRAIN_IDEA_AUDIT_CACHE || 'D:/Workspace/Rocketbrain-Reference-Audit-20261202';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
const classificationFile = path.join(root, 'docs/idea-official-topic-classification-20261202.json');
const gapFile = path.join(root, 'docs/idea-official-gap-triage-20261202.json');
const inventoryFile = path.join(root, 'docs/idea-functional-inventory-20261202.json');
const reviewFile = path.join(root, 'docs/idea-priority-residual-body-review-20261202.json');
const classification = read(classificationFile);
const gaps = read(gapFile);
const inventory = read(inventoryFile);
const summaries = read(path.join(cacheRoot, 'idea-residual-nonui-summaries.json')).summaries;
if (fs.existsSync(reviewFile) && classification.priorityResidualBodyReview === 'docs/idea-priority-residual-body-review-20261202.json') {
  const prior = read(reviewFile);
  if (prior.entries.length !== 145 || classification.bodyReviewedCount !== 751 || gaps.candidates.length !== 126) {
    throw new Error('Existing priority review is incomplete or inconsistent');
  }
  console.log(JSON.stringify({ alreadyApplied: true, reviewed: prior.entries.length, bodyReviewed: classification.bodyReviewedCount }));
  process.exit(0);
}
const byNumber = new Map(classification.entries.map(entry => [entry.number, entry]));
const requirements = new Map([...inventory.rows, ...gaps.candidates].map(row => [row.id, row]));
const priorityCategories = ['Configure projects', 'Configure the IDE', 'Getting started', 'Version control', 'Run code', 'Debug code'];
const selected = summaries.filter(page => {
  const prior = byNumber.get(page.number);
  if (!prior || prior.url !== page.url || prior.bodySha256) throw new Error(`Index/cache mismatch: ${page.number}`);
  return prior.relatedIds.some(id => ['P0', 'P1'].includes(requirements.get(id)?.priority)) ||
    priorityCategories.some(category => page.category.startsWith(category));
});
if (summaries.length !== 363 || selected.length !== 145 || new Set(selected.map(page => page.number)).size !== 145) {
  throw new Error(`Unexpected selection size: ${summaries.length}/${selected.length}`);
}

const overrides = new Map();
function assign(numbers, verdict, relatedIds, reason, condition = null) {
  for (const number of numbers) {
    if (overrides.has(number)) throw new Error(`Duplicate override: ${number}`);
    overrides.set(number, { verdict, relatedIds, reason, condition });
  }
}

// Correct overbroad historical links and separate explicitly conditioned plugins.
assign([9], 'existing-row', ['IDEA-036', 'IDEA-038'], 'Inspection profiles, scopes, and severities support the inspection rows. This overview does not establish vulnerability scanning or a CI quality gate.');
assign([21], 'existing-row', ['IDEA-037'], 'Problems results, quick fixes, and Code Cleanup match the Quick Fix/cleanup row; code conversion is a separate refactoring.');
assign([435, 459], 'plugin-or-edition-condition', ['IDEA-091'], 'Task contexts and issue tracker actions require the separately installed Issue Trackers plugin; changelists alone do not supply them.', 'Issue Trackers plugin must be installed and enabled; time tracking also requires its own plugin.');
assign([487], 'existing-row', ['IDEA-055', 'IDEA-OFFICIAL-GAP-052'], 'The Spring facet, context mapping, unmapped-file warning, and analysis profiles refine the context and framework-facet requirements.', 'Spring support is limited without an Ultimate subscription.');
assign([544], 'plugin-or-edition-condition', ['IDEA-063'], 'Hibernate SQL capture and N+1 tracing fit the debugger row but depend on a separately installed Hibernate Debugger plugin.', 'Hibernate Debugger plugin plus bundled JPA/Database plugins and Hibernate 6 or later.');
assign([550], 'existing-row', ['IDEA-060', 'IDEA-061', 'IDEA-062', 'IDEA-OFFICIAL-GAP-052'], 'The JPA overview documents the query console, reverse engineering/persistence tree, and JPA facet; it does not document Spring Data derived-method behavior.', 'Bundled Jakarta EE: Persistence (JPA) plugin must be enabled.');
assign([554], 'existing-row', ['IDEA-060'], 'The JPA Console runs JPQL/JDQL/HQL/EQL and query results. Its Spring Data dependency prerequisite is not derived repository-method assistance.', 'Bundled JPA and Database Tools plugins, JDK, entity, build, and data source prerequisites.');
assign([596], 'reference-or-troubleshooting', ['IDEA-051', 'IDEA-053', 'IDEA-055', 'IDEA-058', 'IDEA-064'], 'This is a Spring feature overview; individual project, bean, context, runtime, and debugger actions need their dedicated pages.', 'Full Spring assistance requires Ultimate and enabled bundled Spring plugins.');
assign([597], 'existing-row', ['IDEA-051', 'IDEA-052', 'IDEA-056', 'IDEA-057'], 'Spring Boot project creation, starter editing, run and runtime surfaces refine these Spring rows; the overview alone is not a debugger parity test.', 'Full Spring support requires Ultimate and relevant bundled plugins.');
assign([1059], 'existing-gap-group', ['IDEA-OFFICIAL-GAP-088'], 'Directory Mappings configures VCS roots and unregistered repositories, not Git change review.');
assign([1099], 'existing-gap-group', ['IDEA-OFFICIAL-GAP-088', 'IDEA-090'], 'Version Control settings covers VCS activation and change behavior; it is not a separate user flow from those settings contracts.');
assign([1206], 'existing-row', ['IDEA-035', 'IDEA-OFFICIAL-GAP-112'], 'Code | Generate produces Java members and implementation/override methods, not new-file templates.');
assign([1232], 'existing-row', ['IDEA-016'], 'Find Usages and scope/highlight controls do not describe Call Hierarchy.');

// Previously title-only settings and project pages with independent entries/results.
assign([119], 'new-candidate', ['IDEA-OFFICIAL-GAP-123'], 'Project image preview, source-reference popup, external image editor, and resource import are a separate media/file workflow.', 'WebP requires its bundled plugin; AVIF is documented as unsupported.');
assign([125, 133], 'existing-row', ['IDEA-071'], 'Project Structure module/project SDK, language level, output, libraries, and dependency settings refine the existing module-model row.');
assign([128], 'new-candidate', ['IDEA-OFFICIAL-GAP-119'], 'Home recent-project grouping, reopening, switching, relocating, and closing are lifecycle actions beyond opening or importing one project.');
assign([132], 'new-candidate', ['IDEA-OFFICIAL-GAP-124'], 'Settings for New Projects and project-vs-global configuration are distinct from a one-off New Project wizard and settings sync.');
assign([135], 'new-candidate', ['IDEA-OFFICIAL-GAP-126'], 'Save as Directory-Based Format converts legacy .ipr project metadata after opening; local project Open does not perform the conversion.');
assign([141], 'new-candidate', ['IDEA-OFFICIAL-GAP-080'], 'The scope language syntax reference refines the existing custom-scope candidate rather than creating another workflow.');
assign([166], 'new-candidate', ['IDEA-OFFICIAL-GAP-125'], 'Learn tool window opens an interactive tutorial project, tracks lessons, and resets progress; this is an independent onboarding workflow.', 'Bundled IDE Features Trainer plugin must be enabled.');
assign([176], 'new-candidate', ['IDEA-OFFICIAL-GAP-120'], 'Restore Default Settings backs up global IDE configuration, confirms restart, and can import a backup; project cache repair is a different workflow.');
assign([182], 'new-candidate', ['IDEA-OFFICIAL-GAP-121'], 'IDE-specific certificate trust configuration and diagnostics are reusable across enterprise hosts, not a GHE-only clone step.', 'System trust roots and IDE-local Server Certificates have different scope.');
assign([318], 'existing-row', ['IDEA-075', 'IDEA-076', 'IDEA-079', 'IDEA-080'], 'Debugger settings customize session/window activation, breakpoint removal, transport, source switching, and memory agent behavior.');
assign([418], 'new-candidate', ['IDEA-OFFICIAL-GAP-122'], 'The Home-screen file editor without a project has unsaved tabs, language choice, save path, and file trust; Scratch files inside projects differ.');
assign([715, 723], 'existing-row', ['IDEA-073'], 'Application run configuration and its optional Logs tab refine launch configuration and output behavior.');

const retainedReason = (entry, page) => {
  const features = entry.relatedIds.map(id => requirements.get(id)?.feature || requirements.get(id)?.workflow || id).join(' / ');
  if (entry.class === 'existing-row') return `The opening and action headings fit the existing requirement(s): ${features}. This screen does not establish installed UI parity.`;
  if (entry.class === 'new-candidate') return `The opening and action headings fit the already recorded candidate(s): ${features}. No distinct additional entry/result was found in this pass.`;
  if (entry.class === 'reference-or-troubleshooting') return `The opening and headings are a ${/Tutorial|Create your first/.test(page.title) ? 'tutorial' : 'reference or troubleshooting page'}; this pass found no distinct action beyond linked requirements.`;
  return `The body states a plugin or subscription boundary; ${page.title} cannot be counted as a default installed feature without the condition.`;
};
const reviewed = selected.map(page => {
  const prior = byNumber.get(page.number);
  const body = fs.readFileSync(page.localPath, 'utf8');
  const sha = createHash('sha256').update(body).digest('hex');
  if (sha !== page.sha256) throw new Error(`Body hash mismatch: ${page.number}`);
  const correction = overrides.get(page.number);
  const relatedIds = correction?.relatedIds ?? prior.relatedIds;
  for (const id of relatedIds) if (!requirements.has(id) && !/^(IDEA-GAP-|BOTH-WF-|IDEA-OFFICIAL-GAP-1(19|20|21|22|23|24|25|26)$)/.test(id)) throw new Error(`Unknown related ID ${id}`);
  return {
    number: page.number, category: page.category, title: page.title, officialUrl: page.url,
    bodySha256: sha, bodyBytes: page.bytes,
    previousClass: prior.class, previousRelatedIds: prior.relatedIds,
    verdict: correction?.verdict ?? prior.class, relatedIds,
    decisionReason: correction?.reason ?? retainedReason(prior, page),
    condition: correction?.condition ?? null,
    evidence: { headings: page.headings.slice(0, 6), procedureCount: page.procedureCount, opening: page.firstProse.slice(0, 360), conditionLines: page.conditionLines.slice(0, 3) },
    reviewDepth: correction ? 'official-body-action-and-condition-passages' : 'official-body-headings-opening-and-condition-passages',
    directInstalledObservation: false, rocketbrainParityVerified: false,
    uncertainty: 'Public documentation only. Original installed UI, enablement in a concrete project, and Rocketbrain parity remain unverified.'
  };
});
if (reviewed.length !== 145 || overrides.size !== reviewed.filter(row => overrides.has(row.number)).length) throw new Error('Review coverage mismatch');
const review = {
  schemaVersion: 1, asOf: '2026-12-02', sourceIndex: classification.sourceIndex,
  method: '145 priority pages selected from 363 newly cached non-UI title-level pages. All 145 official 2026.3 bodies were SHA-checked and screened through headings, opening, condition signals, and procedures; explicit corrections received action/condition passage review. The other 218 cached non-UI pages and 275 UI Reference pages are not counted as reviewed here.',
  selectedBodyCount: 145, explicitCorrections: overrides.size,
  directInstalledObservationCount: 0, rocketbrainParityVerifiedCount: 0,
  verdictCounts: Object.fromEntries([...new Set(reviewed.map(row => row.verdict))].sort().map(verdict => [verdict, reviewed.filter(row => row.verdict === verdict).length])),
  entries: reviewed
};
write(reviewFile, review);

const patched = structuredClone(classification);
patched.schemaVersion = 5;
patched.priorityResidualBodyReview = 'docs/idea-priority-residual-body-review-20261202.json';
patched.priorityResidualBodyReviewedCount = 145;
patched.bodyReviewedCount = 751;
patched.scope = 'All 27 categories and 1244 official 2026.3 topic titles; 751 public page bodies screened, 493 pages still title-level';
patched.classificationNote += ' Another 145 priority non-UI pages were screened from official bodies, including project, settings, VCS, run, debug, and P0/P1 pages. Plugin/edition gates and direct installed observation remain separate.';
const reviewedByNumber = new Map(reviewed.map(row => [row.number, row]));
patched.entries = patched.entries.map(entry => {
  const row = reviewedByNumber.get(entry.number);
  return row ? { ...entry, class: row.verdict, relatedIds: row.relatedIds, basis: row.decisionReason,
    depth: row.reviewDepth, bodySha256: row.bodySha256, condition: row.condition,
    correctionKind: overrides.has(row.number) ? 'explicit-priority-body-recheck' : 'retained-after-priority-body-screen' } : entry;
});
patched.classCounts = Object.fromEntries([...new Set(patched.entries.map(entry => entry.class))].sort().map(value => [value, patched.entries.filter(entry => entry.class === value).length]));
patched.categoryCounts = [...new Set(patched.entries.map(entry => entry.category))].map(category => ({
  category, count: patched.entries.filter(entry => entry.category === category).length,
  classes: Object.fromEntries([...new Set(patched.entries.filter(entry => entry.category === category).map(entry => entry.class))].sort().map(value => [value, patched.entries.filter(entry => entry.category === category && entry.class === value).length]))
}));
if (patched.entries.length !== 1244 || Object.values(patched.classCounts).reduce((sum, count) => sum + count, 0) !== 1244) throw new Error('Classification cardinality');
write(classificationFile, patched);

const specifications = [
  [119, 'P0', '최근 프로젝트·창 수명주기 관리', ['IDEA-OFFICIAL-GAP-024', 'IDEA-001'], 'Windows 기준 Home 화면, 프로젝트 창, File 메뉴의 흐름을 따로 검수한다.', ['Home 최근 프로젝트 검색·그룹·아이콘 변경과 여러 프로젝트 열기를 확인한다.', '새 창/현재 창/묻기 선택, 재시작 시 다시 열기, 프로젝트 창 전환을 확인한다.', '프로젝트 위치 이동·기본 저장 위치·Close Project/All/Other와 취소·재열기 결과를 확인한다.']],
  [120, 'P1', 'IDE 전역 기본 설정 백업·복원', ['IDEA-001', 'IDEA-OFFICIAL-GAP-003'], '프로젝트별 Repair/Invalidate Caches와 구분하고 전역 설정 백업 범위를 확인한다.', ['File > Manage IDE Settings > Restore Default Settings에서 확인 팝업과 취소를 확인한다.', 'Restore and Restart 뒤 기본 설정과 자동 생성된 백업 위치를 확인한다.', 'Import Settings로 백업을 재적용하고 현재 설정 덮어쓰기·재시작 결과를 확인한다.']],
  [121, 'P1', 'IDE 로컬 서버 인증서 신뢰 관리', ['IDEA-GAP-GHE-IMPORT-001'], '운영체제·IDE/JDK 신뢰 저장소와 외부 Git CLI의 인증서 범위를 구분한다. IDE 저장소가 Git CLI에 적용된다고 가정하지 않는다.', ['기업 TLS 연결에서 시스템 신뢰와 IDE Server Certificates 설정 경로를 확인한다.', 'IDE 로컬 인증서 추가·제거 뒤 IDE 관리 HTTPS 연결의 신뢰 결과를 확인한다.', '외부 Git CLI 인증서 설정과의 분리, 인증 실패 진단, 취소·재시작 후 신뢰 상태를 확인한다.']],
  [122, 'P1', '프로젝트 없이 Home에서 파일 열기·편집', ['IDEA-049', 'IDEA-OFFICIAL-GAP-032'], '공식 2026.3 문서에서는 이전 LightEdit 대신 Home 전체 편집 흐름으로 설명한다.', ['프로젝트 없는 Home에서 Open/drag 또는 New Text File로 파일을 열고 언어를 선택한다.', '새 Untitled 파일의 저장 위치·이름, 기존 파일 자동 저장, 종료 후 미저장 탭 복원을 확인한다.', '첫 파일 신뢰 팝업에서 Safe Mode/Trust File 및 신뢰 위치 설정과 취소를 확인한다.']],
  [123, 'P2', '프로젝트 이미지 미리보기·외부 편집', ['IDEA-002', 'IDEA-015'], 'WebP는 번들 플러그인 활성화가 필요하며 AVIF는 공식 문서상 미지원이다.', ['Project 트리와 이미지 참조에서 열기·Quick Definition 팝업을 확인한다.', 'Jump to external editor 및 편집기 경로 변경·실패를 확인한다.', '이미지를 Resources Root로 가져와 경로 붙여넣기와 재열기 결과를 확인한다.']],
  [124, 'P1', '새 프로젝트 기본 설정과 프로젝트별 설정 범위', ['IDEA-071', 'IDEA-112', 'IDEA-OFFICIAL-GAP-033'], '전역 IDE 설정과 현재 프로젝트 설정, 다음 신규 프로젝트의 기본값을 구분한다.', ['Settings에서 프로젝트 표식과 전역 설정 범위를 확인한다.', 'File > New Projects Setup > Settings for New Projects 변경 후 새 프로젝트에 적용된 값을 확인한다.', '기존 프로젝트에 영향이 없는지, VCS 공유 가능 설정과 로컬 전용 설정을 확인한다.']],
  [125, 'P2', 'Learn 도구창의 IDE 기능 교육', ['IDEA-001'], '번들 IDE Features Trainer 플러그인이 활성화된 경우에만 진입한다.', ['View > Tool Windows > Learn 및 Help > Learn IDE Features 진입을 확인한다.', '교육 프로젝트를 열고 수업 전환·중단·진행 기록을 확인한다.', 'Settings > Tools > Features Trainer에서 알림·진행 초기화와 플러그인 비활성 상태를 확인한다.']],
  [126, 'P3', '레거시 프로젝트 형식을 디렉터리 기반으로 변환', ['IDEA-OFFICIAL-GAP-024'], '구형 .ipr/.iws 프로젝트에서만 의미가 있는 호환 흐름이다.', ['.ipr 프로젝트를 열고 현재 파일 기반 형식을 확인한다.', 'File > Manage IDE Settings > Save as Directory-Based Format을 실행한다.', '.idea 산출물과 재열기·VCS 공유 결과 및 취소/복구를 확인한다.']]
];
for (const [n, priority, workflow, relatedRows, conditions, acceptanceCheckpoints] of specifications) {
  const id = `IDEA-OFFICIAL-GAP-${String(n).padStart(3, '0')}`;
  const pageNumber = { 119: 128, 120: 176, 121: 182, 122: 418, 123: 119, 124: 132, 125: 166, 126: 135 }[n];
  const officialUrl = selected.find(page => page.number === pageNumber)?.url;
  if (!officialUrl) throw new Error(`Candidate source missing: ${n}`);
  if (gaps.candidates.some(candidate => candidate.id === id)) throw new Error(`Candidate already exists: ${id}`);
  const officialUrls = n === 121 ? [officialUrl, 'https://www.jetbrains.com/help/idea/2026.3/settings-tools-server-certificates.html.md'] : [officialUrl];
  gaps.candidates.push({ id, workflow, priority, officialUrls, relatedRows,
    whySeparate: reviewed.find(row => row.number === pageNumber).decisionReason,
    conditions, acceptanceCheckpoints, reviewEvidence: 'official-2026.3-page-body',
    directInstalledObservation: false, rocketbrainParityVerified: false });
}
gaps.schemaVersion = Math.max(gaps.schemaVersion || 1, 4);
gaps.priorityResidualBodyReview = 'docs/idea-priority-residual-body-review-20261202.json';
gaps.priorityResidualBodyReviewedCount = 145;
gaps.deduplication.candidateRecords = gaps.candidates.length;
gaps.deduplication.independentFlowGroupsAmongRecords += specifications.length;
gaps.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements += specifications.length;
gaps.deduplication.priorityResidualPass = { newGroups: specifications.length,
  note: 'Eight additional entry/result groups were separated from local project import, scratch files, global settings, and IDE repair. Counts remain planning units with no installed parity conclusion.' };
gaps.notYetScreenedDeeply = '493 official topic pages remain at title-level after this 145-page priority residual body pass. Additional 218 non-UI bodies were cached but not counted as reviewed; UI Reference 275 pages are assigned to a separate review.';
write(gapFile, gaps);

// Explicitly flag baseline sources that had been used as evidence for the wrong action.
for (const [id, note, checkpoints] of [
  ['IDEA-059', 'The historical JPA Console URL is not evidence for Spring Data derived repository methods. Find a dedicated original source and directly observe this workflow before parity claims.', ['Repository method completion, property-path navigation, and invalid field diagnostics need their own original UI check.', '@Query/native query editing must be tested separately from JPA Console execution.']],
  ['IDEA-063', 'Hibernate Debugger requires a separately installed plugin and Hibernate 6 or later; the base IDE does not establish default availability.', ['Confirm plugin installation and active Hibernate 6+ project before SQL/N+1 checks.', 'Inspect capture, filters, call site, rerun in console, and failure states.']],
  ['IDEA-071', 'Official Project/Module Structure pages make the SDK, language level, module libraries, and output paths explicit.', ['Set project and module SDK/language level independently and confirm build/index effects.', 'Change per-module libraries, production/test output, and inheritance; reopen project to check persistence.']],
  ['IDEA-091', 'Contexts and task integration need the separately installed Issue Trackers plugin; core changelists do not imply task context availability.', ['Check changelist actions with the plugin disabled.', 'Enable Issue Trackers and compare task/context entry, switch, restore, and failure states.']]
]) {
  const row = inventory.rows.find(value => value.id === id);
  if (!row) throw new Error(`Inventory ID missing: ${id}`);
  row.official2026_3PriorityBodyReview = { sourceReview: 'docs/idea-priority-residual-body-review-20261202.json', note, acceptanceCheckpoints: checkpoints,
    directInstalledObservation: false, rocketbrainParityVerified: false };
}
for (const id of ['IDEA-014', 'IDEA-040', 'IDEA-041', 'IDEA-059', 'IDEA-063', 'IDEA-071', 'IDEA-091']) {
  inventory.rows.find(row => row.id === id).officialReference.contentRecheckedThisRound = true;
}
for (const [id, sourceFit, title, url, note, acceptanceCheckpoints] of [
  ['IDEA-014', 'replaced-by-specific-template-doc', 'File templates', 'https://www.jetbrains.com/help/idea/2026.3/using-file-and-code-templates.html.md', 'Generate code describes Java member generation, while File templates is the feature-specific source for new-file templates.', ['Open File and Code Templates and create or edit a template.', 'Use the Project/New entry and check generated file contents, variables, cancel, and persistence.']],
  ['IDEA-040', 'replaced-by-specific-dependency-doc', 'Find vulnerable and malicious dependencies', 'https://www.jetbrains.com/help/idea/2026.3/package-analysis.html.md', 'Generic Code inspections does not establish vulnerability analysis; the package analysis page is the specific official source.', ['Inspect dependency warnings in Maven and Gradle sources.', 'Check vulnerable/malicious package details and fix suggestions under the documented prerequisites.']]
]) {
  const row = inventory.rows.find(value => value.id === id);
  row.officialReference.sourceFit = sourceFit;
  row.officialReference.correctedIndexedTitle = title;
  row.officialReference.correctedIndexedUrl = url;
  row.official2026_3PriorityBodyReview = { sourceReview: 'docs/idea-priority-residual-body-review-20261202.json', note, acceptanceCheckpoints,
    directInstalledObservation: false, rocketbrainParityVerified: false };
}
{
  const row = inventory.rows.find(value => value.id === 'IDEA-041');
  row.officialReference.sourceFit = 'insufficient-for-ci-gate';
  row.official2026_3PriorityBodyReview = { sourceReview: 'docs/idea-priority-residual-body-review-20261202.json',
    note: 'Generic Code inspections discusses Qodana reuse but does not establish CI quality-gate setup; keep this source and original UI behavior unverified.',
    acceptanceCheckpoints: ['Find a dedicated Qodana/CI source and its plugin/account prerequisites.', 'Observe configuration, run, result, and failure from the original product.'],
    directInstalledObservation: false, rocketbrainParityVerified: false };
}
inventory.rows.find(row => row.id === 'IDEA-059').officialReference.sourceFit = 'mismatch-jpa-console-is-not-derived-method-support';
inventory.rows.find(row => row.id === 'IDEA-059').officialReference.historicalConfidence = '문서와 기능 불일치';
write(inventoryFile, inventory);

console.log(JSON.stringify({ reviewed: reviewed.length, explicitCorrections: overrides.size,
  verdictCounts: review.verdictCounts, classCounts: patched.classCounts,
  candidateRecords: gaps.candidates.length, independentGroups: gaps.deduplication.independentFlowGroupsAmongRecords,
  netNewGroups: gaps.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements,
  bodyReviewed: patched.bodyReviewedCount, titleLevelRemaining: 1244 - patched.bodyReviewedCount }, null, 2));
