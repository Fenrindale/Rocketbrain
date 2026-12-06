'use strict';

// Reconciles reviewed official-body summaries with one further batch of
// user-visible IDEA flows. A source marker is never installed acceptance.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const candidates = read('docs/idea-p1-traceability-gaps-131.json').workflowCandidates;
const prior = read('docs/official-user-flow-priority-overlay-136.json').rows;
const contracts = read('docs/requirements-coverage-ledger-20261202-p0ScreenContracts-0001.json').items;
const contractIds = new Set(contracts.map(row => row.id));
const priorUrls = new Set(prior.filter(row => row.product === 'IntelliJ IDEA').map(row => row.official.url));

// The seed states screen positions and adjacent contracts, not an observation
// of either installed application. Optional plugin-dependent flows remain
// separately identified instead of being counted as core screen parity.
const selected = [
  ['109-003', 'Java declaration gutter and Tools > Generate Javadoc dialog', ['P0-SCREEN-011'], 'Rendered Javadoc and gutter appearance', 'core'],
  ['110-005', 'File > Export > Project to Eclipse and Project Structure module format', ['P0-SCREEN-023'], null, 'core'],
  ['110-006', 'Windows idea64.exe launcher followed by project/editor window', ['P0-SCREEN-026'], null, 'core'],
  ['111-001', 'Refactor > Extract > Superclass dialog and preview', ['P0-SCREEN-008'], null, 'core'],
  ['112-003', 'Debug Frames/Threads context menus and Debugger > Data Views settings', ['P0-SCREEN-013'], 'Thread groups, frame labels, variable renderers and inline values', 'core'],
  ['113-003', 'GitHub Actions YAML editor assistance and action-file navigation', ['P0-SCREEN-011'], null, 'plugin-dependent'],
  ['113-004', 'GitLab CI YAML editor assistance and pipeline navigation', ['P0-SCREEN-011'], null, 'plugin-dependent'],
  ['114-001', 'Editor gutter mnemonic popup and View > Tool Windows > Bookmarks', ['P0-SCREEN-001'], 'Bookmark lists, filters, mnemonic overwrite option and tool-window location', 'core'],
  ['114-003', 'Refactor > Make Static dialog and usage preview', ['P0-SCREEN-008'], null, 'core'],
  ['114-004', 'Refactor > Replace Constructor with Factory Method dialog and preview', ['P0-SCREEN-008'], null, 'core'],
  ['115-003', 'View > Appearance > Presentation Assistant and action popup', ['P0-SCREEN-006'], 'Settings > Appearance & Behavior > Presentation Assistant popup placement and style', 'plugin-dependent'],
  ['115-004', 'Appearance settings or image context > Set Background Image dialog', ['P0-SCREEN-006'], 'Image target, placement, opacity and editor/tool-window scope', 'core'],
  ['115-006', 'View > Tool Windows > Learn and Help > Learn IDE', ['P0-SCREEN-006'], 'Learn tool-window placement and lesson state', 'plugin-dependent'],
  ['115-008', 'View > Tool Windows > TODO and Settings > Editor > TODO', ['P0-SCREEN-001', 'P0-SCREEN-006'], 'Patterns, filters, grouping and TODO tool-window placement', 'core'],
  ['115-011', 'Help > Edit Custom VM Options or Help > Edit Custom Properties', ['P0-SCREEN-006'], 'Restart prompt and reopened runtime settings', 'core'],
  ['116-001', 'First-run screen-reader prompt and Settings > Appearance & Behavior > Accessibility', ['P0-SCREEN-006'], 'UI zoom, contrast, sounds and keyboard navigation', 'core'],
  ['116-003', 'Help > Diagnostic Tools > Activity Monitor window', ['P0-SCREEN-006'], 'CPU sorting and diagnostic window position', 'core'],
  ['116-005', 'CSV/TSV editor lower-left Data tab and Configure CSV Format dialog', ['P0-SCREEN-001'], 'Data tab visibility, format, grid layout and cell result', 'plugin-dependent'],
  ['116-006', 'Find Action > IDE Scripting Console', ['P0-SCREEN-003'], 'Console pane and output display', 'plugin-dependent'],
  ['116-007', 'Settings > Languages & Frameworks > Language Servers', ['P0-SCREEN-006'], 'Configured server list, status and diagnostics', 'core'],
  ['116-008', 'Run > Edit Configurations target selection and Run/Debug target settings', ['P0-SCREEN-002'], 'Target dropdown and SSH/Docker/Compose target forms', 'core'],
  ['116-009', 'Editor typo Alt+Enter and Settings > Editor > Natural Languages > Spelling', ['P0-SCREEN-011'], 'Inspection highlight, dictionary scope and intention popup', 'core'],
  ['118-010', 'Settings > Build, Execution, Deployment > Compiler resource patterns', ['P0-SCREEN-006', 'P0-SCREEN-023'], 'Pattern list and generated output tree after build', 'core'],
  ['123-002', 'Database/Persistence context > Flyway migration generator', ['P0-SCREEN-021'], 'Init/diff dialog, schema/model scope and preview output', 'plugin-dependent'],
  ['117-003', 'Refactor > Replace Inheritance with Delegation dialog and preview', ['P0-SCREEN-008'], null, 'plugin-dependent'],
  ['117-004', 'Refactor > Type Migration dialog and preview', ['P0-SCREEN-008'], null, 'core'],
  ['118-001', 'Windows idea64.exe inspect command and generated Problems report', ['P0-SCREEN-006'], 'Offline report import and Problems presentation', 'core'],
  ['118-004', 'File > Project Structure > SDKs > Documentation Paths', ['P0-SCREEN-023'], 'SDK documentation list and Add URL/archive chooser', 'core'],
  ['118-008', 'Jakarta Data repository editor and JDQL navigation/completion', ['P0-SCREEN-011', 'P0-SCREEN-021'], 'Repository gutter and JDQL editor assists', 'plugin-dependent'],
  ['119-002', 'Help > Find Action > Choose Boot Java Runtime', ['P0-SCREEN-006'], 'Boot runtime chooser and restart result distinct from project SDK', 'core'],
];

const sourceById = {
  'IDEA-CAND-109-003': ['partial-source-route', ['src/java/javadoc-vscode.js'], 'Add Javadoc is wired; rendered/Generate Javadoc screens were not located.'],
  'IDEA-CAND-110-006': ['partial-source-route', ['scripts/package-desktop.ps1'], 'The launcher exists; IDEA-compatible file/line arguments are unverified.'],
  'IDEA-CAND-112-003': ['partial-source-route', ['src/java/debug-frames.js', 'src/java/debug.js'], 'Frames and variables have bounded routes; Data Views settings and custom renderers were not located.'],
  'IDEA-CAND-114-001': ['owned-source-bounded', ['src/bookmarks-vscode.js', 'desktop/keyboard-defaults.cjs'], 'Bookmarks, lists and key routes exist; placement and result parity are unverified.'],
  'IDEA-CAND-115-008': ['partial-source-route', ['src/db/todo-vscode.js', 'package.json'], 'TODO route is scoped to DataGrip mode, not the IDEA source view.'],
  'IDEA-CAND-116-005': ['partial-source-route', ['src/db/tabular-file-vscode.js', 'package.json'], 'CSV/TSV table route is DataGrip mode only; the IDEA lower-left Data tab was not located.'],
  'IDEA-CAND-116-007': ['partial-source-route', ['src/java/index.js'], 'JDT and other language engines exist; user-configured LSP server settings were not located.'],
  'IDEA-CAND-116-008': ['partial-source-route', ['src/remote/ssh-java-debug-vscode.js', 'src/devcontainer/vscode.js'], 'SSH/container paths exist; unified IDEA Run Targets configuration was not located.'],
  'IDEA-CAND-115-003': ['no-dedicated-route-found', [], 'Keyboard profile preview is not Presentation Assistant action popup.'],
  'IDEA-CAND-115-011': ['no-dedicated-route-found', [], 'Run-configuration vmArgs is not IDE runtime VM options editing.'],
  'IDEA-CAND-119-002': ['no-dedicated-route-found', [], 'Java engine JDK setup is not the IDE boot runtime selector.'],
};

function articleFor(candidate) {
  const document = read(candidate.officialEvidence.localRecord);
  const matches = document.entries.filter(entry => entry.officialUrl === candidate.officialEvidence.url);
  assert.equal(matches.length, 1, `${candidate.id}: reviewed official body is not unique`);
  const article = matches[0];
  assert.equal(article.markdownBodySha256, candidate.officialEvidence.bodySha256,
    `${candidate.id}: official body digest differs from the candidate record`);
  assert.ok(article.nextSameInputCheck, `${candidate.id}: paired input is absent`);
  return article;
}

const rows = selected.map(([suffix, surface, p0Ids, viewCustomization, distribution], index) => {
  const id = `IDEA-CAND-${suffix}`;
  const candidate = candidates.find(row => row.id === id);
  assert.ok(candidate, `${id}: candidate is absent`);
  const article = articleFor(candidate);
  assert.ok(!priorUrls.has(candidate.officialEvidence.url), `${id}: already in the 136 priority overlay`);
  assert.ok(p0Ids.every(value => contractIds.has(value)), `${id}: adjacent P0 ID is absent`);
  const source = sourceById[id] || ['no-dedicated-route-found', [],
    'No dedicated route was located in the targeted owned-source search; this is not proof of absence.'];
  const currentSource = { assessment: source[0], paths: source[1], limitation: source[2],
    evidenceKind: 'targeted-static-owned-source-only' };
  return {
    id: `IDEA-FLOW-137-${String(index + 1).padStart(2, '0')}`,
    priorCandidateId: id,
    product: 'IntelliJ IDEA',
    referenceVersion: '2026.3',
    title: candidate.title,
    distribution,
    official: { url: candidate.officialEvidence.url,
      bodySha256: candidate.officialEvidence.bodySha256,
      reviewedRecord: candidate.officialEvidence.localRecord },
    requirements: {
      entryPoint: candidate.documented.entry,
      visibleSurface: surface,
      enabledConditions: null,
      interaction: candidate.documented.interaction,
      cancelOutcome: null,
      errorOutcome: null,
      successOutcome: candidate.documented.result,
      restartOrPersistence: null,
      viewCustomization,
    },
    traceability: {
      adjacentP0Ids: p0Ids,
      broadRequirementIds: candidate.relatedBroadRequirementIds,
      dedupeDecision: 'distinct-operation-adjacent-to-broad-P0',
      sameAs136PriorityFlow: false,
      canonicalDenominatorDelta: 0,
    },
    currentSource,
    installedProof: { original: 'not-observed', rocketbrain: 'not-observed',
      pairedSameInputAccepted: false },
    nextPairedInput: `${article.nextSameInputCheck} Inspect entry position, popup, cancellation, error, success and reopening/restart separately; mark undocumented outcomes unknown until observed.`,
  };
});
assert.equal(rows.length, 30);
assert.equal(new Set(rows.map(row => row.priorCandidateId)).size, 30);
assert.equal(new Set(rows.map(row => row.official.url)).size, 30);
for (const row of rows) {
  assert.ok(['owned-source-bounded', 'partial-source-route', 'no-dedicated-route-found']
    .includes(row.currentSource.assessment));
  for (const file of row.currentSource.paths) {
    assert.ok(/^(?:src|desktop|scripts)\//.test(file) || file === 'package.json');
    assert.ok(fs.existsSync(path.join(root, file)), `${row.id}: missing source path ${file}`);
  }
  assert.equal(row.installedProof.pairedSameInputAccepted, false);
}

const counts = {
  selectedFlows: rows.length,
  referenceArticles: rows.length,
  pluginDependent: rows.filter(row => row.distribution === 'plugin-dependent').length,
  core: rows.filter(row => row.distribution === 'core').length,
  sourceAssessment: rows.reduce((out, row) => {
    const key = row.currentSource.assessment; out[key] = (out[key] || 0) + 1; return out;
  }, {}),
  canonicalDenominatorDelta: 0,
  pairedInstalledAcceptedGates: 0,
};
assert.equal(counts.sourceAssessment['owned-source-bounded'], 1);
assert.equal(counts.sourceAssessment['partial-source-route'], 7);
assert.equal(counts.sourceAssessment['no-dedicated-route-found'], 22);
const json = {
  schemaVersion: 1,
  asOf: '2026-12-06',
  baselineCommit: '0fa53fc7',
  purpose: 'Next distinct user-visible IntelliJ IDEA UI/function flows beyond the 136 priority overlay; no parity scoring.',
  inputs: ['docs/idea-p1-traceability-gaps-131.json', 'docs/official-user-flow-priority-overlay-136.json',
    'docs/requirements-coverage-ledger-20261202-p0ScreenContracts-0001.json'],
  evidenceBoundary: 'Official 2026.3 documentation reviewed in prior body records plus targeted owned-source search of src/, desktop/ and package.json. A missing dedicated route is not proof of absence. No installed application operated; undocumented outcomes are null.',
  counts, rows,
};
const markdown = [
  '# IntelliJ IDEA 공식 화면 흐름 후속 대조 — 137',
  '',
  `기존 [IDEA 후보 원장](idea-p1-traceability-gaps-131.json)의 103개 그룹에서 [136 우선 원장](official-user-flow-priority-overlay-136.md)과 직접 겹치는 항목, 이미 P0 화면 계약이 직접 다루는 Find·Run Anything·Repair·Updates 등을 제외하고 **${rows.length}개** 작업 흐름을 고른다. 공식 문서에 없는 취소·오류·재시작 결과는 JSON에서 null로 두었다. 정식 화면 분모 증가 **0**, 원본·Rocketbrain 설치본 같은 입력 수락 **0**이다. 이 배치는 1,275개 공식 문서 전체의 설치본 관찰이 아니다.`,
  '',
  '각 행의 진입·결과는 연결된 IntelliJ IDEA 2026.3 공식 문서의 기존 본문 검토 기록에서 가져왔다. 아래 소스 상태는 Rocketbrain 소스의 한정 검색이며 설치본 화면이나 제품 동등성 판정이 아니다. View 설정과 결과 화면의 위치는 같은 입력으로 별도 대조한다.',
  '',
  '| ID | 공식 문서 흐름 | 진입·화면 | 현재 소스 | 가까운 P0 |',
  '| --- | --- | --- | --- | --- |',
  ...rows.map(row => `| ${row.id} | [${row.title}](${row.official.url}) | ${row.requirements.visibleSurface.replaceAll('|', '\\|')} | ${row.currentSource.assessment} | ${row.traceability.adjacentP0Ids.join(', ')} |`),
  '',
  '다음 동일 입력은 [JSON 원장](idea-visual-flow-review-137.json)의 `nextPairedInput`에 흐름별로 적었다. Windows 잠금 해제 완료 통지 전에는 Craft Anything CLI로 원본·Rocketbrain에 입력하지 않는다. 기업 프로젝트·자격 증명이 보이는 화면은 캡처하지 않는다.',
  '',
].join('\n');

function emit(file, content) {
  const target = path.join(root, file);
  if (process.argv.includes('--check')) {
    assert.equal(fs.readFileSync(target, 'utf8'), content, `${file}: regenerate the checked review`);
  } else fs.writeFileSync(target, content, 'utf8');
}
emit('docs/idea-visual-flow-review-137.json', `${JSON.stringify(json, null, 2)}\n`);
emit('docs/idea-visual-flow-review-137.md', markdown);
console.log(JSON.stringify(counts));
