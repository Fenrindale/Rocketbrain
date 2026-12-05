import fs from 'node:fs';
import path from 'node:path';
import {selected, newCandidates} from './datagrip-requirement-selections-111.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const overlay = read('docs/datagrip-official-topic-overlay-20261205.json');
const requirements = read('docs/reference-requirements-20261201.json');
const inventory = read('docs/datagrip-functional-inventory-20261202.json');
const triage = read('docs/datagrip-p0-topic-triage-20261202.json');
const prior = ['106', '107', '108', '109', '110'].map(v => read('docs/datagrip-requirement-link-proposals-' + v + '.json'));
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
    originalInstalledObserved:false, rocketbrainInstalledObserved:false, rocketbrainSourceReassessed:false
  };
});
const priorCount = prior.reduce((n,b) => n+b.rows.length,0);
const output = {
  schemaVersion:1, asOf:'2026-12-05', product:'DataGrip 2026.3',
  baseOverlay:'docs/datagrip-official-topic-overlay-20261205.json',
  priorProposals:['106','107','108','109','110'].map(v => 'docs/datagrip-requirement-link-proposals-' + v + '.json'),
  sourceMethod:'A sixth bounded review of official help page bodies without direct requirement URLs, concentrated on cloud accounts, SQL editing, formatting, templates and inspections. Recorded HTML hashes come from the prior census. No original or Rocketbrain installed interaction was observed.',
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
  '# DataGrip 공식 문서 요구사항 연결 제안: 여섯 번째 묶음','',
  '2026-12-05. 공식 주제 ' + rows.length + '개를 추가 검토했다. 누적 ' + (priorCount+rows.length) + '/' + output.counts.previouslyUnlinkedOfficialTopics + '개이며 아직 직접 연결 제안이 없는 주제는 ' + output.counts.remainingAfterThisBatch + '개다. 기존 216행 원장은 수정하지 않는다.','',
  '기존 요구사항·갭·후보 연결 ' + output.counts.existingRequirementGapOrCandidateLinksProposed + '건, 새 후보 ' + newCandidates.length + '건이다. 원본 및 Rocketbrain 설치본 입력 검증은 각각 0/' + rows.length + '건이다.','',
  '| 공식 주제 | 제안 연결 | 진입·입력·결과와 판단 |','| --- | --- | --- |',
  ...rows.map(r => '| ['+r.title.replace(' | DataGrip Documentation','').replaceAll('|','\\|')+']('+r.url+') | '+[...r.proposedRequirementIds,...r.newCandidateIds].join(', ')+' | '+[r.documentedEntry,r.documentedInput,r.documentedResult,r.reviewFinding].join(' ')+' |'),
  '','## 신규 후보','',
  '| 후보 | 진입·입력·결과 | 기존 범위와 경계 |','| --- | --- | --- |',
  ...output.newCandidates.map(c => '| ['+c.id+']('+c.evidenceUrl+') | '+[c.entry,c.input,c.result].join(' ')+' | '+c.boundary+' |'),
  '','## 분류 보정과 제한','',
  '- [Google Cloud catalog](https://www.jetbrains.com/help/datagrip/2026.3/clouds-google-cloud.html)은 DG-GAP-CLOUD-CATALOG-001의 일반 공급자 범위에 들어가지만, 현재 그 갭의 공급자별 수용 기준에는 AWS와 Azure만 있다. Google Cloud 경로를 별도 후속 수용 기준에 추가해야 한다.',
  '- [OAuth 2.0 authorization](https://www.jetbrains.com/help/datagrip/2026.3/oauth-2-0-authorization.html)은 HTTP Client의 요청 인증이다. DB 데이터 소스나 클라우드 카탈로그 인증으로 연결하지 않았다.',
  '- [HTTP Proxy](https://www.jetbrains.com/help/datagrip/2026.3/settings-http-proxy.html)는 IDE의 드라이버·플러그인 다운로드 설정이며 DB 연결의 드라이버별 Advanced 프록시와 다르다.',
  '- [EditorConfig](https://www.jetbrains.com/help/datagrip/2026.3/editorconfig.html) 공식 문서는 SQL 파일 미지원을 명시한다. [일반 재포맷](https://www.jetbrains.com/help/datagrip/2026.3/reformat-and-rearrange-code.html) 문구를 SQL EditorConfig 지원의 근거로 사용하지 않았다.','',
  '이번 제안은 공식 문서 본문과 기존 요구사항의 의미 대조이다. 앱 화면·버튼 입력·Rocketbrain 소스 구현 여부는 검증하지 않았다. 재생성 검사는 node scripts/build-datagrip-requirement-links-111.mjs --check.',''
].join('\n');
const jsonPath = path.join(root,'docs/datagrip-requirement-link-proposals-111.json');
const mdPath = path.join(root,'docs/datagrip-requirement-link-proposals-111.md');
const json = JSON.stringify(output,null,2)+'\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(jsonPath,'utf8')!==json || fs.readFileSync(mdPath,'utf8')!==md) throw Error('DataGrip 111 proposal differs from deterministic source.');
} else {
  fs.writeFileSync(jsonPath,json);
  fs.writeFileSync(mdPath,md);
}
console.log(JSON.stringify(output.counts));
