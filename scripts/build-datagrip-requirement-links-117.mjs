import fs from 'node:fs';
import path from 'node:path';
import {selected, newCandidates} from './datagrip-requirement-selections-117.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const overlay = read('docs/datagrip-official-topic-overlay-20261205.json');
const requirements = read('docs/reference-requirements-20261201.json');
const inventory = read('docs/datagrip-functional-inventory-20261202.json');
const triage = read('docs/datagrip-p0-topic-triage-20261202.json');
const prior = ['106', '107', '108', '109', '110', '111', '112', '113', '114', '115', '116'].map(v => read('docs/datagrip-requirement-link-proposals-' + v + '.json'));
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
  if (!topic || topic.directRequirementIds.length || topic.screenCandidateIds.length ||
      screenSlugs.has(row.slug) || flowSlugs.has(row.slug) || priorSlugs.has(row.slug)) {
    throw Error('Not remaining unlinked non-screen topic: ' + row.slug);
  }
  if (!topic.priorBodyReview?.officialHtmlSha256) throw Error('Missing recorded body hash: ' + row.slug);
  if ((!row.ids.length && !row.newCandidates.length) || row.ids.some(id => !validIds.has(id))) {
    throw Error('Unknown requirement/gap link: ' + row.slug);
  }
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
  priorProposals:['106','107','108','109','110','111','112','113','114','115','116'].map(v => 'docs/datagrip-requirement-link-proposals-' + v + '.json'),
  sourceMethod:'A twelfth bounded review of official help page bodies without direct requirement URLs, concentrated on remaining task/context, editor-language, optional integration, settings and UI-reference flows. Recorded HTML hashes come from the prior census. No original or Rocketbrain installed interaction was observed.',
  counts:{
    previouslyUnlinkedOfficialTopics:overlay.counts.topicsWithoutDirectRequirementLink,
    priorProposalTopics:priorCount,
    remainingBeforeThisBatch:overlay.counts.topicsWithoutDirectRequirementLink-priorCount,
    selectedTopics:rows.length,
    remainingAfterThisBatch:overlay.counts.topicsWithoutDirectRequirementLink-priorCount-rows.length,
    existingRequirementGapOrCandidateLinksProposed:rows.reduce((n,r) => n+r.proposedRequirementIds.length,0),
    newRequirementCandidates:newCandidates.length,
    originalInstalledObserved:0, rocketbrainInstalledObserved:0
  },
  rows,
  newCandidates:newCandidates.map(c => ({...c,evidenceUrl:topics.get(c.sourceSlug).url}))
};
const md = [
  '# DataGrip 공식 문서 요구사항 연결 제안: 열두 번째 묶음','',
  '2026-12-05. 공식 주제 ' + rows.length + '개를 추가 검토했다. 누적 ' + (priorCount+rows.length) + '/' + output.counts.previouslyUnlinkedOfficialTopics + '개이며 아직 직접 연결 제안이 없는 주제는 ' + output.counts.remainingAfterThisBatch + '개다. 기존 216행 원장은 수정하지 않는다.','',
  '기존 요구사항·갭·후보 연결 ' + output.counts.existingRequirementGapOrCandidateLinksProposed + '건, 새 후보 ' + newCandidates.length + '건이다. 원본 및 Rocketbrain 설치본 입력 검증은 각각 0/' + rows.length + '건이다.','',
  '| 공식 주제 | 제안 연결 | 진입·입력·결과와 판단 |','| --- | --- | --- |',
  ...rows.map(r => '| ['+r.title.replace(' | DataGrip Documentation','').replaceAll('|','\\|')+']('+r.url+') | '+[...r.proposedRequirementIds,...r.newCandidateIds].join(', ')+' | '+[r.documentedEntry,r.documentedInput,r.documentedResult,r.reviewFinding].join(' ')+' |'),
  '','## 명령·팝업 입력 분기','',
  '| 공식 주제 | 입력 | 문서상 결과 |','| --- | --- | --- |',
  ...rows.filter(r => r.documentedInteractionBranches.length).flatMap(r => r.documentedInteractionBranches.map(b => '| ['+r.slug+']('+r.url+') | '+b.input+' | '+b.result+' |')),
  '','## 신규 후보','',
  '| 후보 | 진입·입력·결과 | 기존 범위와 경계 |','| --- | --- | --- |',
  ...output.newCandidates.map(c => '| ['+c.id+']('+c.evidenceUrl+') | '+[c.entry,c.input,c.result].join(' ')+' | '+c.boundary+' |'),
  '','## 분류 보정과 제한','',
  '- [Vagrant 문서](https://www.jetbrains.com/help/datagrip/2026.3/vagrant-support.html)의 플러그인 설치 제목·본문은 Space라고 쓰면서 선행 조건은 Vagrant 플러그인을 요구한다. 이 모순을 설치 확인 없이 임의로 정정하지 않았다.',
  '- [PostgreSQL Sakila Docker 튜토리얼](https://www.jetbrains.com/help/datagrip/2026.3/run_postgresql_sakila_database_in_docker_container.html)의 Go 프로젝트 작성 단계는 다른 제품에서 복사된 것으로 보인다. DataGrip의 Go 프로젝트 지원 근거로 세지 않았다.',
  '- [Kubernetes](https://www.jetbrains.com/help/datagrip/2026.3/kubernetes.html), [Helm](https://www.jetbrains.com/help/datagrip/2026.3/helm.html), [Terraform](https://www.jetbrains.com/help/datagrip/2026.3/terraform.html)은 각각 선택 플러그인과 외부 CLI에 의존한다. 공식 본문에 보이는 입력·결과를 후보로 남겼지만 Rocketbrain 지원 상태는 판단하지 않았다.',
  '- [Markdown](https://www.jetbrains.com/help/datagrip/2026.3/markdown.html)의 Ctrl+B는 굵게이며 [YAML](https://www.jetbrains.com/help/datagrip/2026.3/yaml.html)에서는 앵커 탐색이다. [폴더 비교](https://www.jetbrains.com/help/datagrip/2026.3/differences-viewer-for-folders.html)의 Ctrl+Enter는 전체 동기화다. 같은 키를 화면 문맥별로 분리 기록했다.',
  '- [Gist](https://www.jetbrains.com/help/datagrip/2026.3/share-code-with-gists.html)와 [GitLab Snippet](https://www.jetbrains.com/help/datagrip/2026.3/share-code-with-gitlab-snippets.html)은 외부 서비스 업로드와 가시성 선택이 있다. 문서 검토 중 실제 업로드는 하지 않았다.',
  '- 남은 미연결 주제에는 이전 화면·흐름 후보와 중복되는 항목, 지원 종료된 통합 플러그인, JetBrains 런타임/라이선스 전용 설명이 포함된다. 이 묶음은 해당 항목을 기능 완료로 계산하지 않는다.','',
  '이번 제안은 공식 문서 본문과 기존 요구사항의 의미 대조이다. 앱 화면·버튼 입력·Rocketbrain 소스 구현 여부는 검증하지 않았다. 재생성 검사는 node scripts/build-datagrip-requirement-links-117.mjs --check.',''
].join('\n');
const jsonPath = path.join(root,'docs/datagrip-requirement-link-proposals-117.json');
const mdPath = path.join(root,'docs/datagrip-requirement-link-proposals-117.md');
const json = JSON.stringify(output,null,2)+'\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(jsonPath,'utf8')!==json || fs.readFileSync(mdPath,'utf8')!==md) throw Error('DataGrip 117 proposal differs from deterministic source.');
} else {
  fs.writeFileSync(jsonPath,json);
  fs.writeFileSync(mdPath,md);
}
console.log(JSON.stringify(output.counts));
