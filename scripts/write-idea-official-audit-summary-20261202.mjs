import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const docs = path.join(root, 'docs');
const read = name => JSON.parse(fs.readFileSync(path.join(docs, name), 'utf8'));
const index = read('idea-official-topic-classification-20261202.json');
const review = read('idea-official-body-review-20261202.json');
const provisional = read('idea-official-provisional-body-review-20261202.json');
const view = read('idea-view-customization-20261202.json');
const priority = read('idea-priority-residual-body-review-20261202.json');
const residual = read('idea-residual-nonui-body-review-20261202.json');
const uiReference = read('idea-ui-reference-body-review-20261202.json');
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
  `2026-12-02 기준 [공식 목차](${index.sourceIndex})의 27개 대분류, **1,244개 URL**을 모두 제목으로 1차 분류하고 공식 본문을 최소 1차로 선별했다. [255개 판정](idea-official-body-review-20261202.json), [338개 판정](idea-official-provisional-body-review-20261202.json), [View 18개 판정](idea-view-customization-20261202.json), [우선 비 UI 145개](idea-priority-residual-body-review-20261202.json), [잔여 비 UI 218개](idea-residual-nonui-body-review-20261202.json), [UI Reference 283개](idea-ui-reference-body-review-20261202.json)의 중복을 빼면 **${index.bodyReviewedCount}개 고유 본문**이다. [URL별 판정 JSON](idea-official-topic-classification-20261202.json)에 연결과 깊이를 기록했다. 문서 페이지 수는 기능 수가 아니다.`,
  '',
  '| 판정 | 문서 수 | 의미 |', '| --- | ---: | --- |',
  row('기존 IDEA/DataGrip 행', 'existing-row', '기존 작업 범위와 연결. 본문을 읽은 일부도 설치본 동작은 미확인이다.'),
  row('기존 보충 요구·gap', 'existing-gap-group', '이미 기록된 요구에 속하며 새 후보로 중복 계수하지 않는다.'),
  row('신규 작업 후보 문서', 'new-candidate', '여러 페이지가 한 작업군을 설명할 수 있다. 독립 작업군은 아래에서 별도 집계한다.'),
  row('플러그인·에디션·플랫폼 조건', 'plugin-or-edition-condition', '현재 기본 설치의 보편 기능으로 단정할 수 없다.'),
  row('참조·문제해결', 'reference-or-troubleshooting', '독립 진입점으로 세지 않는다. UI 세부는 후속 관찰 대상이다.'),
  row('미판정', 'unknown', '본문 판정 후 남은 항목이다.'),
  '',
  `본문 선별은 페이지별 제목·도입부·활성 조건을 기본으로 하고, 오연결·신규 후보는 선별한 절차와 설정 내용을 더 읽었다. 338개 옛 잠정 연결 중 **${provisional.retainedProvisional}개는 절차 전체를 깊게 확인하지 못했다.** 제목 수준만 남은 문서는 **${1244-index.bodyReviewedCount}개**다. 원본 설치본의 메뉴·팝업·동작 확인과 Rocketbrain 동등성 확인 건수는 이 문서 조사에서 **0개**다. DataGrip과 같은 slug의 문서는 주제 교차 근거로만 사용했다.`,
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
  '255개 문서에서 새 후보 근거 65개를 37개 작업군으로 묶었다. 앞선 후보와 합쳐 78개 기록, 73개 작업군, 이전 보충 요구 5개 그룹 제외 순신규 68개 그룹이었다. 이 수는 구현률이나 제품 기능 수가 아니다.',
  '',
  '## 잠정 매핑 338개 본문 재판정', '',
  `잠정 매핑 338개는 기존 행 ${provisional.counts['existing-row']||0}, 기존 gap ${provisional.counts['existing-gap-group']||0}, 새 후보 근거 문서 ${provisional.counts['new-candidate']||0}, 조건 ${provisional.counts['plugin-or-edition-condition']||0}, 참조 ${provisional.counts['reference-or-troubleshooting']||0}개로 판정했다. 수정된 연결과 보존한 잠정 연결을 [문서별 원장](idea-official-provisional-body-review-20261202.json)에 구분했다.`,
  '',
  `현재 후보 문서 ${c['new-candidate']||0}건은 [요구 후보 원장](idea-official-gap-triage-20261202.json)의 **${gap.candidates.length}개 기록**을 뒷받침한다. 소스별 변형을 합친 작업군은 **${gap.deduplication.independentFlowGroupsAmongRecords}개**, 이전 보충 요구와 겹치는 5개를 제외한 순신규 후보는 **${gap.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements}개 그룹**이다.`,
  '',
  '## View·도구창 18개 본문 판정', '',
  `[View·도구창 요구 원장](idea-view-customization-20261202.json)에 표시 토글, 도킹·크기·모드, 레이아웃, 메뉴·툴바 동작, 플러그인 상태를 **${view.flows.length}개 상태 전환 흐름**으로 기록했다. 새 독립 후보는 메뉴·툴바 액션 구성 1개다. 종료 뒤 복원처럼 공식 본문만으로 확정되지 않는 결과는 설치본 검증 관문으로 남겼다.`,
  '',
  '## P0/P1 우선 비 UI 145개 본문 판정', '',
  `제목 단계였던 비 UI 문서 363개를 확보하고, P0/P1 연결 및 프로젝트·설정·VCS·실행·디버그 범주의 ${priority.selectedBodyCount}개를 본문으로 선별했다. 이 중 ${priority.explicitCorrections}개는 연결 또는 조건을 명시적으로 바로잡았다. 나머지 비 UI 218개와 UI Reference 275개는 이 배치에서 본문 판정하지 않았다. [페이지별 해시·이전/새 연결·근거](idea-priority-residual-body-review-20261202.json)를 참조한다.`,
  '',
  '대표 정정: JPA Console은 JPQL/HQL 실행의 근거이며 Spring Data 파생 메서드의 근거가 아니다. 일반 Code inspections 문서는 취약점 탐지·CI 품질 게이트를 입증하지 않는다. Directory Mappings는 Git 변경 검토가 아니라 VCS 루트 설정이다. Contexts·Tasks에는 Issue Trackers 외부 플러그인이, Hibernate Debugger에는 별도 플러그인과 Hibernate 6 이상이 필요하다.',
  '',
  '## 잔여 비 UI 218개 본문 판정', '',
  `남은 비 UI ${residual.selectedBodyCount}개를 본문으로 선별했다. ${residual.explicitCorrections}개는 기존 행·gap·조건을 명시적으로 수정했다. Artifacts 설정·Build Artifacts와 별도 배포 HTTP Client CLI 두 작업군을 추가했다. [페이지별 원장](idea-residual-nonui-body-review-20261202.json)에 해시·판정·검토 깊이를 기록했다. IntelliJ의 Confirm Drop 화면은 DataGrip의 기존 DG-NEW-DROP-OBJECT 요구에 연결했다.`,
  '',
  '## UI Reference 283개 본문 판정', '',
  `UI Reference ${uiReference.entries.length}개를 [별도 원장](idea-ui-reference-body-review-20261202.json)에서 판정했다. 앞선 View 검토의 8개와 겹쳐 고유 문서 합계에는 275개를 새로 더했다. Copy, 외부 파일 충돌, HTTP 프록시, Swing GUI Designer, 비밀번호 저장, Startup Tasks의 6개 독립 후보를 추가했다. Server Certificates는 기존 후보 121에 합쳤다. 설치된 원본 화면에서 직접 누른 검증은 0건이다.`,
  '',
  '## 남은 검수', '',
  `1. 제목 수준만 남은 ${1244-index.bodyReviewedCount}개와 첫 단계만 확인한 페이지의 상세 절차를 우선순위대로 검증한다.`,
  '2. 실제 IntelliJ 설치본에서 메뉴·도구창·팝업·취소·실패·성공을 직접 기록한다.',
  '3. 같은 시나리오를 Rocketbrain 설치본에서 실행하고 차이를 기록한다.',
  ''
].join('\n');
fs.writeFileSync(path.join(docs, 'idea-official-topic-classification-20261202.md'), main);

const originalMd = fs.readFileSync(path.join(docs, 'idea-official-gap-triage-20261202.md'), 'utf8');
let before = originalMd.split('\n## 255개 본문 추가 판정')[0];
before = before.replace(/추가 검수 항목 \d+개/, `추가 검수 항목 ${gap.candidates.length}개`)
  .replace(/새 독립 작업 후보는 \*\*\d+개 그룹\*\*/, `새 독립 작업 후보는 **${gap.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements}개 그룹**`)
  .replace(/(?:초기 1차 )*중복 판정은 41개 기록 중/, '초기 1차 중복 판정은 41개 기록 중')
  .replace('따라서 **이번에 새로 드러난 독립 작업 후보는 31개 그룹**이다. 31은', '따라서 **1차에서 새로 드러난 독립 작업 후보는 31개 그룹**이었다. 31은')
  .replace(/이번 기록에는 \d+개 공식 본문 재판정이 추가됐다\.[^\n]*/, `현재까지 공식 문서 ${index.bodyReviewedCount}개 고유 본문을 최소 1차로 선별했다. 절차 전체를 깊게 읽거나 설치본의 화면·동작을 직접 확인했다는 뜻은 아니다.`)
  .replace(/이번 선별은 프로젝트·빌드·테스트·분석·VCS·Spring\/JPA 중심이다\.[\s\S]*$/, `현재까지 공식 문서 ${index.bodyReviewedCount}개 고유 본문을 최소 1차로 선별했다. 절차 전체를 깊게 읽거나 설치본의 화면·동작을 직접 확인했다는 뜻은 아니다.`);
before = before.replace('대표 문서를 읽어', '공식 본문을 최소 1차로 선별해');
const candidates = gap.candidates.slice(41,78);
const nextCandidates = gap.candidates.slice(78,117);
const viewCandidate = gap.candidates.find(x=>x.id==='IDEA-OFFICIAL-GAP-118');
const priorityCandidates = gap.candidates.filter(x=>Number(x.id.slice(-3))>=119&&Number(x.id.slice(-3))<=126);
const residualCandidates = gap.candidates.filter(x=>Number(x.id.slice(-3))>=127&&Number(x.id.slice(-3))<=128);
const uiCandidates = gap.candidates.filter(x=>Number(x.id.slice(-3))>=129);
const lines = [
  '', '## 255개 본문 추가 판정', '',
  `기존 미판정 255개 중 ${review.counts['new-candidate']||0}개 문서에서 새 검수 항목 ${candidates.length}개를 묶었다. 기존 31개 순신규 작업군과 진입·결과를 대조해 별도 작업군으로 판정했다. 원래의 가져오기 5개 보충 요구는 다시 세지 않았다. 아래 항목은 문서 기반 후보이며 원본 설치본에서 직접 누른 결과가 아니다.`,
  '', '| 우선 | 추가 검수 항목 | 공식 근거 | 수용 기준 |', '| --- | --- | --- | --- |',
  ...candidates.map(x => `| ${x.priority} | ${x.workflow} | ${x.officialUrls.map((u,i)=>`[${i+1}](${u})`).join(' · ')} | ${x.acceptanceCheckpoints.join(' → ')} |`),
  '',
  '이 단계까지 후보 78개 기록은 73개 작업군이었고, 종전 보충 요구와 중복된 5개를 빼면 순신규 68개였다. 진입·결과 수용 기준은 [후보 JSON](idea-official-gap-triage-20261202.json), 본문 해시와 문서 판정은 [255개 본문 JSON](idea-official-body-review-20261202.json)에 기록했다.',
  '', '## 잠정 연결 338개 본문 재판정', '',
  `기존 행으로 잠정 연결했던 338개 중 ${provisional.counts['new-candidate']||0}개 문서가 새 후보의 근거가 됐다. IDE CLI 개요는 앞선 후보 061과 합쳤고, 나머지 49개 문서는 ${nextCandidates.length}개 새 작업군으로 묶었다. 기존 행 재연결·플러그인 조건·참조 문서의 판단은 [338개 본문 원장](idea-official-provisional-body-review-20261202.json)에 URL별로 기록했다.`,
  '', '| 우선 | 추가 검수 항목 | 공식 근거 | 수용 기준 |', '| --- | --- | --- | --- |',
  ...nextCandidates.map(x=>`| ${x.priority} | ${x.workflow} | ${x.officialUrls.map((u,i)=>`[${i+1}](${u})`).join(' · ')} | ${x.acceptanceCheckpoints.join(' → ')} |`),
  '',
  '잠정 연결 338개 재판정까지 후보 117개 기록은 112개 작업군이었고, 이전 보충 요구 5개를 제외한 순신규는 107개 그룹이었다.',
  '', '## View·도구창 동작 18개 본문', '',
  `정적 화면 대신 [View 상태 전환 요구](idea-view-customization-20261202.md) ${view.flows.length}개를 IDEA-001, 설정 동기화 IDEA-112, 플러그인 IDEA-114에 연결했다. 메뉴·툴바의 사용자 액션 구성은 Quick Lists 팝업과 구분했다.`,
  '', '| 우선 | 추가 검수 항목 | 공식 근거 | 수용 기준 |', '| --- | --- | --- | --- |',
  `| ${viewCandidate.priority} | ${viewCandidate.workflow} | ${viewCandidate.officialUrls.map((u,i)=>`[${i+1}](${u})`).join(' · ')} | ${viewCandidate.acceptanceCheckpoints.join(' → ')} |`,
  '',
  '## P0/P1 우선 비 UI 145개 본문', '',
  `프로젝트 수명주기, IDE 설정 복원, 인증서, 프로젝트 없는 파일 편집 등 ${priorityCandidates.length}개 독립 작업군을 새로 분리했다. 이미 있던 모듈 설정은 IDEA-071에 수용 기준을 추가했고, JPA Console과 Spring Data 파생 메서드의 근거는 분리했다. [145개 본문 원장](idea-priority-residual-body-review-20261202.json)에 페이지별 판정을 기록했다.`,
  '', '| 우선 | 추가 검수 항목 | 공식 근거 | 수용 기준 |', '| --- | --- | --- | --- |',
  ...priorityCandidates.map(x=>`| ${x.priority} | ${x.workflow} | ${x.officialUrls.map((u,i)=>`[${i+1}](${u})`).join(' · ')} | ${x.acceptanceCheckpoints.join(' → ')} |`),
  '',
  '## 잔여 비 UI 218개 본문', '',
  'Artifact 구성·Build Artifacts와 별도 HTTP Client CLI 실행을 새 독립 흐름으로 분리했다. Confirm Drop은 이미 DataGrip 후보 DG-NEW-DROP-OBJECT에 있으므로 중복하지 않았다. [218개 본문 원장](idea-residual-nonui-body-review-20261202.json)에 기존 행·조건·참조 문서 연결을 기록했다.',
  '', '| 우선 | 추가 검수 항목 | 공식 근거 | 수용 기준 |', '| --- | --- | --- | --- |',
  ...residualCandidates.map(x=>`| ${x.priority} | ${x.workflow} | ${x.officialUrls.map((u,i)=>`[${i+1}](${u})`).join(' · ')} | ${x.acceptanceCheckpoints.join(' → ')} |`),
  '',
  '## UI Reference 283개 본문', '',
  '기존 View 검토의 8개와 중복되는 283개 공식 UI Reference 문서를 [별도 원장](idea-ui-reference-body-review-20261202.json)에서 선별했다. 새 독립 흐름 6개를 기존 인증서 후보 121 및 다른 요구와 대조했다. 원본 설치본 클릭과 Rocketbrain 동등성은 0건이다.',
  '', '| 우선 | 추가 검수 항목 | 공식 근거 | 수용 기준 |', '| --- | --- | --- | --- |',
  ...uiCandidates.map(x=>`| ${x.priority} | ${x.workflow} | ${x.officialUrls.map((u,i)=>`[${i+1}](${u})`).join(' · ')} | ${x.acceptanceCheckpoints.join(' → ')} |`),
  '',
  `현재 후보 ${gap.candidates.length}개 기록은 ${gap.deduplication.independentFlowGroupsAmongRecords}개 작업군이고, 이전 보충 요구 5개를 제외한 순신규는 ${gap.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements}개 그룹이다. 원본 IntelliJ 화면과 Rocketbrain 동작 일치는 이번 문서 조사에서 확인하지 않았다.`,
  ''
];
fs.writeFileSync(path.join(docs, 'idea-official-gap-triage-20261202.md'), `${before.trimEnd()}\n${lines.join('\n')}`);
console.log(JSON.stringify({topicPages:index.entries.length,bodyReview:review.entries.length,candidateRecords:gap.candidates.length,netNewGroups:gap.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements}));
