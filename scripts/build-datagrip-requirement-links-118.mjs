import fs from 'node:fs';
import path from 'node:path';
import {selected, newCandidates} from './datagrip-requirement-selections-118.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const overlay = read('docs/datagrip-official-topic-overlay-20261205.json');
const requirements = read('docs/reference-requirements-20261201.json');
const inventory = read('docs/datagrip-functional-inventory-20261202.json');
const triage = read('docs/datagrip-p0-topic-triage-20261202.json');
const prior = ['106', '107', '108', '109', '110', '111', '112', '113', '114', '115', '116', '117'].map(v => read('docs/datagrip-requirement-link-proposals-' + v + '.json'));
const screens = read('docs/datagrip-ui-reference-screen-candidates-104.json');
const flows = read('docs/datagrip-priority-screen-flow-dedupe-20261205.json');
const topics = new Map(overlay.topics.map(t => [t.slug, t]));
const validIds = new Set([
  ...requirements.rows.filter(r => r.product === 'DataGrip').map(r => r.id),
  ...inventory.gaps.map(g => g.id),
  ...triage.newIndependentCandidates.map(c => c.id),
  ...prior.flatMap(batch => batch.newCandidates.map(c => c.id))
]);
const slugFromUrl = url => new URL(url).pathname.split('/').at(-1);
const screenSlugs = new Set(screens.candidates.map(r => slugFromUrl(r.officialUrl)));
const flowSlugs = new Set(flows.rows.map(r => slugFromUrl(r.url)));
const priorSlugs = new Set(prior.flatMap(batch => batch.rows.map(r => r.slug)));
const seen = new Set();
for (const row of selected) {
  if (seen.has(row.slug)) throw Error('Duplicate: ' + row.slug);
  seen.add(row.slug);
  const topic = topics.get(row.slug);
  if (!topic || topic.directRequirementIds.length || priorSlugs.has(row.slug)) {
    throw Error('Not remaining unlinked topic: ' + row.slug);
  }
  if (!topic.priorBodyReview?.officialHtmlSha256) throw Error('Missing recorded body hash: ' + row.slug);
  if (row.ids.some(id => !validIds.has(id)) ||
      (!row.ids.length && !row.newCandidates.length && row.coverageDecision !== 'not-applicable-to-rocketbrain')) {
    throw Error('Unknown requirement/gap link: ' + row.slug);
  }
  if (row.reviewClass === 'existing-screen-candidate') {
    if (!screenSlugs.has(row.slug) || row.existingScreenCandidateIds.length !== 1 ||
        !topic.screenCandidateIds.includes(row.existingScreenCandidateIds[0])) throw Error('Missing screen linkage: ' + row.slug);
  } else if (row.existingScreenCandidateIds.length || screenSlugs.has(row.slug)) throw Error('Unexpected screen linkage: ' + row.slug);
  if (row.reviewClass === 'existing-flow-review') {
    if (!flowSlugs.has(row.slug) || !row.priorFlowDecision) throw Error('Missing flow linkage: ' + row.slug);
  } else if (row.priorFlowDecision || flowSlugs.has(row.slug)) throw Error('Unexpected flow linkage: ' + row.slug);
  for (const key of ['entry','input','result','finding']) if (!row[key]) throw Error('Missing ' + key + ': ' + row.slug);
  for (const branch of row.interactionBranches) if (!branch.input || !branch.result) throw Error('Incomplete interaction branch: ' + row.slug);
}
if (selected.length !== 40) throw Error('Expected 40 selected topics, got ' + selected.length);
const candidateIds = new Set();
for (const candidate of newCandidates) {
  if (candidateIds.has(candidate.id) || validIds.has(candidate.id) || !seen.has(candidate.sourceSlug)) {
    throw Error('Duplicate or detached candidate: ' + candidate.id);
  }
  candidateIds.add(candidate.id);
}
for (const row of selected) for (const id of row.newCandidates) if (!candidateIds.has(id)) throw Error('Undefined candidate: ' + id);
for (const candidate of newCandidates) if (!selected.some(row => row.newCandidates.includes(candidate.id))) throw Error('Unreferenced candidate: ' + candidate.id);
const rows = selected.map(item => {
  const topic = topics.get(item.slug);
  return {
    slug:item.slug, url:topic.url, title:topic.title,
    priorWorkGroup:topic.category.workGroup, priorTriageTarget:topic.triageTarget,
    recordedOfficialHtmlSha256:topic.priorBodyReview.officialHtmlSha256,
    proposedRequirementIds:item.ids, newCandidateIds:item.newCandidates,
    reviewClass:item.reviewClass, coverageDecision:item.coverageDecision,
    existingScreenCandidateIds:item.existingScreenCandidateIds, priorFlowDecision:item.priorFlowDecision,
    documentedEntry:item.entry, documentedInput:item.input, documentedResult:item.result,
    reviewFinding:item.finding,
    documentedInteractionBranches:item.interactionBranches,
    originalInstalledObserved:false, rocketbrainInstalledObserved:false, rocketbrainSourceReassessed:false
  };
});
const priorCount = prior.reduce((n,b) => n+b.rows.length,0);
const output = {
  schemaVersion:1, asOf:'2026-12-05', product:'DataGrip 2026.3',
  baseOverlay:'docs/datagrip-official-topic-overlay-20261205.json',
  priorProposals:['106','107','108','109','110','111','112','113','114','115','116','117'].map(v => 'docs/datagrip-requirement-link-proposals-' + v + '.json'),
  sourceMethod:'A thirteenth bounded review of official help page bodies without direct requirement URLs. Previously catalogued 25 supplemental screens and eight flow-dedupe rows are linked to requirement candidates without creating duplicate UI candidates. Seven other reference/troubleshooting/plugin/runtime pages are classified separately. Recorded HTML hashes come from the prior census. No original or Rocketbrain installed interaction was observed.',
  counts:{
    previouslyUnlinkedOfficialTopics:overlay.counts.topicsWithoutDirectRequirementLink,
    priorProposalTopics:priorCount,
    remainingBeforeThisBatch:overlay.counts.topicsWithoutDirectRequirementLink-priorCount,
    selectedTopics:rows.length,
    remainingAfterThisBatch:overlay.counts.topicsWithoutDirectRequirementLink-priorCount-rows.length,
    existingRequirementGapOrCandidateLinksProposed:rows.reduce((n,r) => n+r.proposedRequirementIds.length,0),
    newRequirementCandidates:newCandidates.length,
    existingScreenCandidatesReferenced:rows.filter(r => r.reviewClass === 'existing-screen-candidate').length,
    priorFlowReviewsReferenced:rows.filter(r => r.reviewClass === 'existing-flow-review').length,
    sourceOnlyWithoutApplicableRequirement:rows.filter(r => r.coverageDecision === 'not-applicable-to-rocketbrain').length,
    originalInstalledObserved:0, rocketbrainInstalledObserved:0
  },
  rows,
  newCandidates:newCandidates.map(c => ({...c,evidenceUrl:topics.get(c.sourceSlug).url}))
};
const md = [
  '# DataGrip 공식 문서 요구사항 연결 제안: 열세 번째 묶음','',
  '2026-12-05. 공식 주제 ' + rows.length + '개를 추가 검토했다. 누적 ' + (priorCount+rows.length) + '/' + output.counts.previouslyUnlinkedOfficialTopics + '개이며 아직 직접 연결 제안이 없는 주제는 ' + output.counts.remainingAfterThisBatch + '개다. 기존 216행 원장은 수정하지 않는다.','',
  '기존 요구사항·갭·후보 연결 ' + output.counts.existingRequirementGapOrCandidateLinksProposed + '건, 기존 화면 후보 ' + output.counts.existingScreenCandidatesReferenced + '개와 사전 흐름 검토 ' + output.counts.priorFlowReviewsReferenced + '개를 재사용했다. 새 후보 ' + newCandidates.length + '건이다. 원본 및 Rocketbrain 설치본 입력 검증은 각각 0/' + rows.length + '건이다.','',
  '| 공식 주제 | 제안 연결·사전 화면 근거 | 진입·입력·결과와 판단 |','| --- | --- | --- |',
  ...rows.map(r => '| ['+r.title.replace(' | DataGrip Documentation','').replaceAll('|','\\|')+']('+r.url+') | '+[...r.proposedRequirementIds,...r.newCandidateIds,...r.existingScreenCandidateIds,r.priorFlowDecision].filter(Boolean).join(', ')+' | '+[r.documentedEntry,r.documentedInput,r.documentedResult,r.reviewFinding].join(' ')+' |'),
  '','## 명령·팝업 입력 분기','',
  '| 공식 주제 | 입력 | 문서상 결과 |','| --- | --- | --- |',
  ...rows.filter(r => r.documentedInteractionBranches.length).flatMap(r => r.documentedInteractionBranches.map(b => '| ['+r.slug+']('+r.url+') | '+b.input+' | '+b.result+' |')),
  '','## 신규 후보','',
  '없음. 이미 등록된 화면·흐름 후보와 요구사항을 직접 연결했다.','',
  '','## 분류 보정과 제한','',
  '- [공식 FAQ](https://www.jetbrains.com/help/datagrip/2026.3/faq-about-datagrip.html)는 임의 JDBC 드라이버로 일반 연결·SQL92 보조는 가능하되 방언별 고급 기능은 없을 수 있다고 구분한다. 같은 FAQ의 NoSQL·stored-code debugging을 향후 계획이라고 하는 문장은 현재 [MongoDB](https://www.jetbrains.com/help/datagrip/2026.3/mongodb.html)와 [Oracle 디버깅](https://www.jetbrains.com/help/datagrip/2026.3/debugging-code.html) 문서와 충돌한다.',
  '- [Quick Lists](https://www.jetbrains.com/help/datagrip/2026.3/settings-quick-lists.html)는 같은 페이지에서 항목 번호가 0–9까지라는 설명과 0–9 다음 알파벳이 이어진다는 설명을 모두 한다. 번호 상한은 설치본 관찰 전 확정하지 않았다.',
  '- [중복 스키마 객체 해결](https://www.jetbrains.com/help/datagrip/2026.3/schema-objects-are-duplicated.html)은 내부 Registry 값을 바꾸면 introspection이 느려진다고 경고한다. 검색 단계의 키 문자열에는 점 앞에 공백이 섞여 있어 키 이름을 그 단계에서 복사하지 않았다.',
  '- [메뉴·도구모음 가이드](https://www.jetbrains.com/help/datagrip/2026.3/customize-actions-menus-and-toolbars.html)는 아이콘 저장소를 DataGrip Community Edition이라고 부르지만 [FAQ](https://www.jetbrains.com/help/datagrip/2026.3/faq-about-datagrip.html)는 Community Edition이 없다고 한다. 저장소 명칭을 제품 기능 근거로 사용하지 않았다.',
  '- [부팅 Java 런타임](https://www.jetbrains.com/help/datagrip/2026.3/switching-boot-jdk.html)은 원본 DataGrip의 JVM 전용 동작이다. Rocketbrain의 Java 프로젝트 JDK/언어 엔진 설정과 연결하지 않아 적용 가능한 새 요구사항을 만들지 않았다.',
  '- [프로젝트 분석](https://www.jetbrains.com/help/datagrip/2026.3/project-analysis.html)의 스캔은 일시 중지·취소 불가, 분석은 일시 중지·재개 가능하나 취소 불가다. [XSLT 출력](https://www.jetbrains.com/help/datagrip/2026.3/run-debug-configuration-xslt.html)의 Save to File은 기존 파일을 확인 없이 덮어쓴다.',
  '- 남은 7개는 이전 통합 Big Data Tools 기능 5개와 JetBrains 서비스·라이선스 전용 설명 2개다. 다음 묶음에서 지원 종료 또는 제품 전용 문서로 별도 분류한다.','',
  '이번 제안은 공식 문서 본문과 기존 요구사항의 의미 대조이다. 앱 화면·버튼 입력·Rocketbrain 소스 구현 여부는 검증하지 않았다. 재생성 검사는 node scripts/build-datagrip-requirement-links-118.mjs --check.',''
].join('\n');
const jsonPath = path.join(root,'docs/datagrip-requirement-link-proposals-118.json');
const mdPath = path.join(root,'docs/datagrip-requirement-link-proposals-118.md');
const json = JSON.stringify(output,null,2)+'\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(jsonPath,'utf8')!==json || fs.readFileSync(mdPath,'utf8')!==md) throw Error('DataGrip 118 proposal differs from deterministic source.');
} else {
  fs.writeFileSync(jsonPath,json);
  fs.writeFileSync(mdPath,md);
}
console.log(JSON.stringify(output.counts));
