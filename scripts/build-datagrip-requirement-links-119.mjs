import fs from 'node:fs';
import path from 'node:path';
import {selected} from './datagrip-requirement-selections-119.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const overlay = read('docs/datagrip-official-topic-overlay-20261205.json');
const requirements = read('docs/reference-requirements-20261201.json');
const inventory = read('docs/datagrip-functional-inventory-20261202.json');
const triage = read('docs/datagrip-p0-topic-triage-20261202.json');
const versions = Array.from({length:13}, (_, i) => String(106+i));
const prior = versions.map(v => read('docs/datagrip-requirement-link-proposals-' + v + '.json'));
const topics = new Map(overlay.topics.map(t => [t.slug, t]));
const priorSlugs = new Set(prior.flatMap(batch => batch.rows.map(r => r.slug)));
const validIds = new Set([
  ...requirements.rows.filter(r => r.product === 'DataGrip').map(r => r.id),
  ...inventory.gaps.map(g => g.id),
  ...triage.newIndependentCandidates.map(c => c.id),
  ...prior.flatMap(batch => batch.newCandidates.map(c => c.id))
]);
const remaining = overlay.topics.filter(t => !t.directRequirementIds.length && !priorSlugs.has(t.slug));
if (selected.length !== 7 || remaining.length !== 7) throw Error('Expected exactly seven final topics.');
if (new Set(selected.map(r => r.slug)).size !== 7) throw Error('Duplicate final topic.');
if (selected.some(r => !remaining.some(t => t.slug === r.slug))) throw Error('Final selection differs from remaining official topics.');
for (const item of selected) {
  const topic = topics.get(item.slug);
  if (!topic.priorBodyReview?.officialHtmlSha256 || topic.screenCandidateIds.length) throw Error('Missing prior review or preexisting screen: '+item.slug);
  if (item.proposedRequirementIds.length || item.relatedRequirementIds.some(id => !validIds.has(id))) throw Error('Incorrect final linkage: '+item.slug);
  if (!['retired-plugin-reference','vendor-service-only','vendor-license-only'].includes(item.classification)) throw Error('Unknown classification: '+item.slug);
  for (const key of ['entry','input','result','finding']) if (!item[key]) throw Error('Missing '+key+': '+item.slug);
  for (const branch of item.interactionBranches) if (!branch.input || !branch.result) throw Error('Incomplete branch: '+item.slug);
}
const rows = selected.map(item => {
  const topic = topics.get(item.slug);
  return {
    slug:item.slug, url:topic.url, title:topic.title,
    priorWorkGroup:topic.category.workGroup, priorTriageTarget:topic.triageTarget,
    recordedOfficialHtmlSha256:topic.priorBodyReview.officialHtmlSha256,
    classification:item.classification, proposedRequirementIds:[], newCandidateIds:[],
    relatedReplacementRequirementIds:item.relatedRequirementIds,
    documentedEntry:item.entry, documentedInput:item.input, documentedResult:item.result,
    reviewFinding:item.finding, documentedInteractionBranches:item.interactionBranches,
    originalInstalledObserved:false, rocketbrainInstalledObserved:false, rocketbrainSourceReassessed:false
  };
});
const priorCount = prior.reduce((n,b) => n+b.rows.length,0);
const priorLinkedTopics = prior.reduce((n,b) => n+b.rows.filter(r => r.proposedRequirementIds.length || r.newCandidateIds.length).length,0);
const output = {
  schemaVersion:1, asOf:'2026-12-05', product:'DataGrip 2026.3',
  baseOverlay:'docs/datagrip-official-topic-overlay-20261205.json',
  priorProposals:versions.map(v => 'docs/datagrip-requirement-link-proposals-' + v + '.json'),
  sourceMethod:'Final bounded review of the seven official help pages without direct requirement URLs after batches 106–118. Retired Big Data plugins and JetBrains-only daemon/licensing are classified as source-only references, not active Rocketbrain requirements. Official help bodies were reopened; recorded hashes come from the prior census. No original or Rocketbrain installed interaction was observed.',
  counts:{
    previouslyUnlinkedOfficialTopics:overlay.counts.topicsWithoutDirectRequirementLink,
    priorProposalTopics:priorCount, remainingBeforeThisBatch:remaining.length,
    selectedTopics:rows.length, remainingAfterThisBatch:overlay.counts.topicsWithoutDirectRequirementLink-priorCount-rows.length,
    cumulativeTopicsReviewed:priorCount+rows.length,
    cumulativeTopicsWithProposedRequirementOrCandidate:priorLinkedTopics,
    cumulativeTopicsClassifiedWithoutApplicableRequirement:priorCount+rows.length-priorLinkedTopics,
    retiredPluginReferencePages:rows.filter(r => r.classification === 'retired-plugin-reference').length,
    vendorOnlyPages:rows.filter(r => r.classification.startsWith('vendor-')).length,
    newRequirementCandidates:0, originalInstalledObserved:0, rocketbrainInstalledObserved:0
  },
  rows, newCandidates:[]
};
const md = [
  '# DataGrip 공식 문서 요구사항 연결 제안: 열네 번째 묶음','',
  '2026-12-05. 마지막 공식 주제 7개를 검토해 전체 미연결 주제 '+output.counts.cumulativeTopicsReviewed+'/'+output.counts.previouslyUnlinkedOfficialTopics+'개의 제안·분류 원장을 완성했다. 기존 216행 원장은 수정하지 않았다.','',
  '누적 '+priorLinkedTopics+'개는 기존 요구사항·갭·후보와 직접 연결을 제안했고 '+output.counts.cumulativeTopicsClassifiedWithoutApplicableRequirement+'개는 현재 Rocketbrain에 적용할 요구사항이 없는 공식 문서로 분류했다. 이 숫자는 구현률·화면 동등성·원본 관찰률이 아니다. 원본 및 Rocketbrain 설치본 입력 검증은 각각 0/7건이다.','',
  '| 공식 주제 | 분류 | 문서의 입력·결과와 연결 판단 |','| --- | --- | --- |',
  ...rows.map(r => '| ['+r.title.replace(' | DataGrip Documentation','').replaceAll('|','\\|')+']('+r.url+') | '+r.classification+' | '+[r.documentedEntry,r.documentedInput,r.documentedResult,r.reviewFinding].join(' ')+(r.relatedReplacementRequirementIds.length?' 관련 대체 후보: '+r.relatedReplacementRequirementIds.join(', '):'')+' |'),
  '','## 독립 입력 분기','',
  '| 공식 주제 | 입력 | 문서상 결과 |','| --- | --- | --- |',
  ...rows.filter(r => r.documentedInteractionBranches.length).flatMap(r => r.documentedInteractionBranches.map(b => '| ['+r.slug+']('+r.url+') | '+b.input+' | '+b.result+' |')),
  '','## 누락·문서 오류와 범위','',
  '- [이전 Big Data Tools 통합 플러그인](https://www.jetbrains.com/help/datagrip/2026.3/big-data-tools-configuration.html), [Flink](https://www.jetbrains.com/help/datagrip/2026.3/big-data-tools-flink.html), [Metastore Core](https://www.jetbrains.com/help/datagrip/2026.3/big-data-tools-metastore-core.html), [Spark](https://www.jetbrains.com/help/datagrip/2026.3/big-data-tools-spark.html)은 2026.2까지만 호환된다고 명시된다. [Zeppelin](https://www.jetbrains.com/help/datagrip/2026.3/big-data-tools-zeppelin-notebooks.html)은 2023.3까지다. 이 5개는 현재 기능 후보 누락이 아니라 지원 종료 문서다.',
  '- [통합 플러그인 안내](https://www.jetbrains.com/help/datagrip/2026.3/big-data-tools-configuration.html)는 현재 Remote File Systems와 Big Data Tools Core가 지원된다고 안내한다. 그 동작은 0.115·0.116의 별도 요구사항 후보에 연결되어 있다.',
  '- [JetBrainsd](https://www.jetbrains.com/help/datagrip/2026.3/jetbrainsd.html)는 JetBrains Toolbox/IDE의 jetbrains:// URI 전달 서비스다. 본문에는 서비스 이름을 Jebrainsd로 잘못 쓴 문장이 있지만 이를 독립 앱의 서비스 이름이나 동작 근거로 옮기지 않았다.',
  '- [Register DataGrip](https://www.jetbrains.com/help/datagrip/2026.3/register.html)의 trial, JetBrains Account, 서버·코드 활성화와 비상 토큰 경로는 JetBrains 제품 라이선스에 속한다. Rocketbrain의 독립 배포 요구사항으로 복제하지 않았다.',
  '- 앞선 묶음의 [DataGrip FAQ](https://www.jetbrains.com/help/datagrip/2026.3/faq-about-datagrip.html)·[Vagrant](https://www.jetbrains.com/help/datagrip/2026.3/vagrant-support.html)·[Quick Lists](https://www.jetbrains.com/help/datagrip/2026.3/settings-quick-lists.html)·[중복 스키마 해결](https://www.jetbrains.com/help/datagrip/2026.3/schema-objects-are-duplicated.html) 문서의 상충·오탈자도 각 행의 판단과 0.117·0.118 분류 메모에 남겼다.',
  '- 474/474는 공식 본문을 요구사항에 연결하거나 적용 불가로 분류한 문서 검토 범위다. 216개 기능의 구현, 원본 화면 입력, 설치본 수락을 뜻하지 않는다.','',
  '재생성 검사는 node scripts/build-datagrip-requirement-links-119.mjs --check.',''
].join('\n');
const jsonPath = path.join(root,'docs/datagrip-requirement-link-proposals-119.json');
const mdPath = path.join(root,'docs/datagrip-requirement-link-proposals-119.md');
const json = JSON.stringify(output,null,2)+'\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(jsonPath,'utf8')!==json || fs.readFileSync(mdPath,'utf8')!==md) throw Error('DataGrip 119 proposal differs from deterministic source.');
} else {
  fs.writeFileSync(jsonPath,json);
  fs.writeFileSync(mdPath,md);
}
console.log(JSON.stringify(output.counts));
