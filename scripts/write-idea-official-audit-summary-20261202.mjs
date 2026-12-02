import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const docs = path.join(root, 'docs');
const read = name => JSON.parse(fs.readFileSync(path.join(docs, name), 'utf8'));
const index = read('idea-official-topic-classification-20261202.json');
const review = read('idea-official-body-review-20261202.json');
const gap = read('idea-official-gap-triage-20261202.json');
const c = index.classCounts;
const row = (name, key, note) => `| ${name} | ${c[key] || 0} | ${note} |`;
const short = name => name.replace(' (all pages)', '').replace('IntelliJ\u00a0IDEA','IntelliJ IDEA');
const category = x => {
  const v=x.classes;
  return `| ${short(x.category)} | ${x.count} | ${v['existing-row']||0} | ${v['existing-gap-group']||0} | ${v['new-candidate']||0} | ${v['plugin-or-edition-condition']||0} | ${v['reference-or-troubleshooting']||0} | ${v.unknown||0} |`;
};
const main = [
  '# IntelliJ IDEA 2026.3 공식 목차 판정',
  '',
  `2026-12-02 기준 [공식 목차](${index.sourceIndex})의 27개 대분류, **1,244개 URL**을 모두 제목으로 1차 분류했다. 그중 제목만으로 미판정이던 **255개 공식 본문을 추가로 확인**했다. 문서 페이지 수는 기능 수가 아니다. [URL별 판정 JSON](idea-official-topic-classification-20261202.json)과 [본문 검토 원장](idea-official-body-review-20261202.json)에 근거와 불확실성을 남겼다.`,
  '',
  '| 판정 | 문서 수 | 의미 |', '| --- | ---: | --- |',
  row('기존 IDEA/DataGrip 행', 'existing-row', '기존 작업 범위와 연결. 이 중 초기 356개는 여전히 제목·범주 기반 잠정 연결이다.'),
  row('기존 보충 요구·gap', 'existing-gap-group', '이미 기록된 요구에 속하며 새 후보로 중복 계수하지 않는다.'),
  row('신규 작업 후보 문서', 'new-candidate', '여러 페이지가 한 작업군을 설명할 수 있다. 독립 작업군은 아래에서 별도 집계한다.'),
  row('플러그인·에디션·플랫폼 조건', 'plugin-or-edition-condition', '현재 기본 설치의 보편 기능으로 단정할 수 없다.'),
  row('참조·문제해결', 'reference-or-troubleshooting', '독립 진입점으로 세지 않는다. UI 세부는 후속 관찰 대상이다.'),
  row('미판정', 'unknown', '본문 판정 후 남은 항목이다.'),
  '',
  `초기 제목 분류에서 기존 행으로 연결한 **356개 잠정 매핑**은 이번 255건 본문 판정에 포함되지 않았다. 나머지 **989개 문서의 본문은 전수 확인하지 않았다.** 전체 설치본의 메뉴·팝업·동작 확인과 Rocketbrain 동등성 확인 건수는 이 조사에서 **0개**다. DataGrip과 같은 slug의 문서는 주제 교차 근거로만 사용했다.`,
  '',
  '## 대분류별 집계', '',
  '| 공식 대분류 | 전체 | 기존 행 | 기존 gap | 새 후보 문서 | 조건 | 참조 | 미판정 |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ...index.categoryCounts.map(category),
  `| **합계** | **${index.entries.length}** | **${c['existing-row']||0}** | **${c['existing-gap-group']||0}** | **${c['new-candidate']||0}** | **${c['plugin-or-edition-condition']||0}** | **${c['reference-or-troubleshooting']||0}** | **${c.unknown||0}** |`,
  '',
  '## 255개 본문 재판정', '',
  `초기 미판정 255개는 기존 행 ${review.counts['existing-row']||0}, 기존 gap ${review.counts['existing-gap-group']||0}, 신규 후보 문서 ${review.counts['new-candidate']||0}, 조건 ${review.counts['plugin-or-edition-condition']||0}, 참조 ${review.counts['reference-or-troubleshooting']||0}개로 분류했다. AspectJ는 [공식 본문](https://www.jetbrains.com/help/idea/2026.3/aspectj.html.md)에 2021.2부터 플러그인 별도 설치가 필요하다고 명시되어 조건으로 판정했다.`,
  '',
  `후보 문서 ${c['new-candidate']||0}건은 [요구 후보 원장](idea-official-gap-triage-20261202.json)의 **${gap.candidates.length}개 기록**을 뒷받침한다. 소스별 변형을 합친 작업군은 **${gap.deduplication.independentFlowGroupsAmongRecords}개**, 이미 있던 보충 요구와 겹치는 5개 그룹을 제외한 새 후보는 **${gap.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements}개 그룹**이다. 이 수는 구현률이나 제품 기능 수가 아니다.`,
  '',
  '## 남은 검수', '',
  '1. 기존 행에 잠정 연결한 356개와 그 외 제목 분류 문서의 본문을 우선순위대로 다시 확인한다.',
  '2. 실제 IntelliJ 설치본에서 메뉴·도구창·팝업·취소·실패·성공을 직접 기록한다.',
  '3. 같은 시나리오를 Rocketbrain 설치본에서 실행하고 차이를 기록한다.',
  ''
].join('\n');
fs.writeFileSync(path.join(docs, 'idea-official-topic-classification-20261202.md'), main);

const originalMd = fs.readFileSync(path.join(docs, 'idea-official-gap-triage-20261202.md'), 'utf8');
let before = originalMd.split('\n## 255개 본문 추가 판정')[0];
before = before.replace('추가 검수 항목 41개', `추가 검수 항목 ${gap.candidates.length}개`)
  .replace('새 독립 작업 후보는 **31개 그룹**', `새 독립 작업 후보는 **${gap.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements}개 그룹**`)
  .replace('중복 판정은 41개 기록 중', '초기 1차 중복 판정은 41개 기록 중')
  .replace('따라서 **이번에 새로 드러난 독립 작업 후보는 31개 그룹**이다. 31은', '따라서 **1차에서 새로 드러난 독립 작업 후보는 31개 그룹**이었다. 31은')
  .replace(/이번 선별은 프로젝트·빌드·테스트·분석·VCS·Spring\/JPA 중심이다\.[\s\S]*$/, '이번 기록에는 255개 공식 본문 재판정이 추가됐다. 989개는 제목 분류 수준이며, 실제 설치본의 화면·동작은 이 조사에서 직접 확인하지 않았다.');
const candidates = gap.candidates.slice(41);
const lines = [
  '', '## 255개 본문 추가 판정', '',
  `기존 미판정 255개 중 ${review.counts['new-candidate']||0}개 문서에서 새 검수 항목 ${candidates.length}개를 묶었다. 기존 31개 순신규 작업군과 진입·결과를 대조해 별도 작업군으로 판정했다. 원래의 가져오기 5개 보충 요구는 다시 세지 않았다. 아래 항목은 문서 기반 후보이며 원본 설치본에서 직접 누른 결과가 아니다.`,
  '', '| 우선 | 추가 검수 항목 | 공식 근거 | 수용 기준 |', '| --- | --- | --- | --- |',
  ...candidates.map(x => `| ${x.priority} | ${x.workflow} | ${x.officialUrls.map((u,i)=>`[${i+1}](${u})`).join(' · ')} | ${x.acceptanceCheckpoints.join(' → ')} |`),
  '',
  `전체 ${gap.candidates.length}개 후보 기록은 ${gap.deduplication.independentFlowGroupsAmongRecords}개 작업군이다. 종전 보충 요구와 중복된 5개를 빼면 새 검수 작업군은 ${gap.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements}개다. 진입·결과 수용 기준은 [후보 JSON](idea-official-gap-triage-20261202.json), 본문 해시와 문서 판정은 [본문 JSON](idea-official-body-review-20261202.json)에 기록했다.`,
  ''
];
fs.writeFileSync(path.join(docs, 'idea-official-gap-triage-20261202.md'), `${before.trimEnd()}\n${lines.join('\n')}`);
console.log(JSON.stringify({topicPages:index.entries.length,bodyReview:review.entries.length,candidateRecords:gap.candidates.length,netNewGroups:gap.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements}));
