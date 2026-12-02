import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root=process.cwd();
const docs=path.join(root,'docs');
const cacheRoot=process.env.ROCKETBRAIN_IDEA_AUDIT_CACHE||'D:/Workspace/Rocketbrain-Reference-Audit-20261202';
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const write=(file,value)=>fs.writeFileSync(file,`${JSON.stringify(value,null,2)}\n`);
const source=read(path.join(cacheRoot,'idea-ui-customization-pages.json'));
const indexFile=path.join(docs,'idea-official-topic-classification-20261202.json');
const gapFile=path.join(docs,'idea-official-gap-triage-20261202.json');
const inventoryFile=path.join(docs,'idea-functional-inventory-20261202.json');
const index=read(indexFile),gap=read(gapFile),inventory=read(inventoryFile);
const byNumber=new Map(source.records.map(x=>[x.number,x]));
if(source.records.length!==18)throw new Error('Expected 18 official UI pages');

const flows=[
  {id:'IDEA-UI-VIEW-01',priority:'P0',name:'View > Appearance 요소 표시·숨김',relatedIds:['IDEA-001'],pageNumbers:[167,169,757,916],entry:'View | Appearance and Settings | Appearance',checkpoints:['Toolbar, Navigation Bar, Tool Window Bars, Status Bar, Status Bar Widgets를 각각 켜고 끈다.','Main Menu의 Hamburger, Merge with Main Toolbar, Show above Main Toolbar 세 상태의 배치와 메뉴 진입을 대조한다.','Navigation Bar 위치 및 필드·메서드 표시 하위 선택, Keep popups open for toggle items의 연속 토글·Esc·포커스 이탈 결과를 확인한다.'],persistence:'원본 문서가 재시작 상태를 확정하지 않으므로 저장 후 재시작을 설치본에서 검증한다.'},
  {id:'IDEA-UI-VIEW-02',priority:'P0',name:'도구창 버튼·열기·숨김·복원',relatedIds:['IDEA-001'],pageNumbers:[179,169],entry:'View | Tool Windows, left/right stripes, More tool windows',checkpoints:['조건부 Project/Run/Database 창을 표시하고 stripe 버튼의 생성·위치·이름·미배치 창 More 메뉴를 확인한다.','활성 창 숨기기, 모든 창 숨기기, 직전 열린 창 집합 복원의 전환 결과를 확인한다.','에디터와 도구창 포커스 이동, 헤더 Group Tabs의 탭·드롭다운 상태를 확인한다.'],persistence:'설치본을 재시작해 열린 창 집합과 버튼 위치의 저장 결과를 검증한다.'},
  {id:'IDEA-UI-VIEW-03',priority:'P0',name:'도구창 위치·크기·프레임',relatedIds:['IDEA-001'],pageNumbers:[152,757],entry:'Tool window header Move to, drag, Window | Active Tool Window | Resize',checkpoints:['좌우·상하 도킹 이동, splitter 드래그와 키보드 Resize 결과를 비교한다.','Remember size for each tool window와 widescreen/side-by-side를 켠 상태의 크기·배치를 확인한다.','별도 에디터 프레임으로 이동하고 메인 프레임으로 복귀한다.'],persistence:'창별 크기 및 프레임 위치가 종료·재시작 후 어떻게 복구되는지는 설치본에서 확인한다.'},
  {id:'IDEA-UI-VIEW-04',priority:'P0',name:'도구창 View Mode',relatedIds:['IDEA-001'],pageNumbers:[178,179],entry:'Window | Active Tool Window | View Mode or header menu',checkpoints:['Dock Pinned과 Dock Unpinned의 비활성 시 표시 차이를 확인한다.','Undock, Float, Window 각각에서 에디터 덮기·메인 창 동행·독립 창 결과를 확인한다.','모드 변경 중 포커스, 다른 도구창 열기, 닫기·취소의 상태 전이를 확인한다.'],persistence:'모드 상태의 종료·재시작 유지 여부는 설치본에서 확인한다.'},
  {id:'IDEA-UI-VIEW-05',priority:'P0',name:'사용자 도구창 레이아웃',relatedIds:['IDEA-001'],pageNumbers:[165],entry:'Window | Layouts and Quick Switch Scheme',checkpoints:['Save Current Layout as New, Save Changes, Apply를 각각 실행한다.','Rename/Delete와 Default 복원을 확인하며 Default·현재 사용 레이아웃의 제한을 표시한다.','Quick Switch Scheme과 메뉴에서 같은 레이아웃을 적용해 위치·크기·모드를 비교한다.'],persistence:'저장한 레이아웃의 재시작 후 복원과 실패를 설치본에서 검증한다.'},
  {id:'IDEA-UI-VIEW-06',priority:'P0',name:'IDE 화면 모드 전환',relatedIds:['IDEA-001'],pageNumbers:[159,169],entry:'View | Appearance, Quick Switch Scheme, Find Action',checkpoints:['Full Screen, Distraction Free, Presentation, Zen, Compact 각각의 진입·해제를 확인한다.','도구창·메뉴·편집기 글꼴·상태바의 각 모드 표시 결과를 대조한다.','다른 모드와 순차 전환하고 원래 배치로 복원한다.'],persistence:'마지막 모드의 재시작 정책은 설치본에서 확인한다.'},
  {id:'IDEA-UI-VIEW-07',priority:'P1',name:'편집기 탭·표시 세부 설정',relatedIds:['IDEA-001','IDEA-012','IDEA-037'],pageNumbers:[406,758,835],entry:'Settings | Editor | General | Editor Tabs and Appearance',checkpoints:['탭 위치·숨김·스크롤·압축·다중행·pinned 별도 행을 변경한다.','preview tab, 탭 한도, 닫기 뒤 다음 탭 선택 결과를 확인한다.','코드 전구·인레이·미리보기 표시와 설정 적용을 대조한다.'],persistence:'설정 저장·재열기와 다중 편집기 그룹 결과를 확인한다.'},
  {id:'IDEA-UI-VIEW-08',priority:'P1',name:'메뉴·툴바 액션 구성',relatedIds:['IDEA-001','IDEA-OFFICIAL-GAP-118'],pageNumbers:[167,916],entry:'Settings | Appearance & Behavior | Menus and Toolbars',checkpoints:['Main Toolbar와 Main Menu에 Add Action·구분선을 추가하고 순서를 바꾼다.','숨김·삭제·아이콘 교체 뒤 실제 상단 위치와 메뉴 팝업을 확인한다.','Restore로 기본 배치를 되돌리고 설정 저장·재시작 결과를 확인한다.'],persistence:'사용자 구성을 저장하고 재시작 뒤 위치·동작을 설치본에서 검증한다.'},
  {id:'IDEA-UI-VIEW-09',priority:'P1',name:'플러그인 설치·활성·업데이트와 UI 조건',relatedIds:['IDEA-114'],pageNumbers:[172,808,937,960],entry:'Settings | Plugins and Required Plugins',checkpoints:['Installed/Bundled/Suggested/Marketplace/사용자 저장소에서 검색·정렬·상세·의존성을 확인한다.','Marketplace/ZIP 설치, 활성·비활성, 업데이트, 제거와 번들 제거 제한을 확인한다.','재시작 요구, 프로젝트별 필수 버전 하한·상한, 누락 알림 및 메뉴·도구창 표시 변화와 저장소 URL 추가·제거를 확인한다.'],persistence:'재시작 후 활성 상태와 기능 메뉴·도구창의 표시 결과를 확인한다.'},
  {id:'IDEA-UI-VIEW-10',priority:'P1',name:'UI 설정 백업·복원',relatedIds:['IDEA-112'],pageNumbers:[158],entry:'Backup and Sync settings or manual ZIP export/import',checkpoints:['메뉴·툴바·도구창·플러그인 활성 상태의 저장 범위를 확인한다.','ZIP export/import 및 이전 버전 설정 가져오기의 결과를 확인한다.','동기화 실패·충돌·오프라인 상황과 복구 이력을 표시한다.'],persistence:'JetBrains 계정 서비스 대신 Rocketbrain 자체 저장·동기 방식의 UI 결과를 검증한다.'},
];

const pageMap={152:['IDEA-001'],158:['IDEA-112'],159:['IDEA-001'],165:['IDEA-001'],167:['IDEA-001','IDEA-GAP-QUICK-LISTS-001','IDEA-OFFICIAL-GAP-118'],169:['IDEA-001'],172:['IDEA-114'],178:['IDEA-001'],179:['IDEA-001'],406:['IDEA-001','IDEA-012'],757:['IDEA-001'],758:['IDEA-001','IDEA-012','IDEA-037'],759:['IDEA-001'],808:['IDEA-114'],835:['IDEA-001'],916:['IDEA-OFFICIAL-GAP-118'],937:['IDEA-114'],960:['IDEA-114']};
const pages=source.records.map(record=>{
  if(createHash('sha256').update(fs.readFileSync(record.localPath,'utf8')).digest('hex')!==record.bodySha256)throw new Error(`Body hash mismatch ${record.number}`);
  const indexEntry=index.entries.find(x=>x.number===record.number);
  if(!indexEntry||indexEntry.url!==record.url)throw new Error(`Index mismatch ${record.number}`);
  return {number:record.number,title:record.title,officialUrl:record.url,bodySha256:record.bodySha256,relatedIds:pageMap[record.number],flowIds:flows.filter(x=>x.pageNumbers.includes(record.number)).map(x=>x.id),previousClass:indexEntry.class,reviewDepth:'official-body-actions-and-settings-passages',directInstalledObservation:false,rocketbrainParityVerified:false};
});
const ledger={schemaVersion:1,asOf:'2026-12-02',product:'IntelliJ IDEA 2026.3',method:'18 official View/Appearance/Tool Windows/Plugins pages were read for entries and state transitions. Acceptance checkpoints are documentation-derived; original installed UI and Rocketbrain parity have not been observed.',officialPages:18,flowCount:flows.length,independentNewCandidate:'IDEA-OFFICIAL-GAP-118',directInstalledObservationCount:0,rocketbrainParityVerifiedCount:0,pages,flows};
write(path.join(docs,'idea-view-customization-20261202.json'),ledger);

const body=[
  '# IntelliJ IDEA View·도구창 조작 요구',
  '',
  '2026-12-02 공식 본문 18개를 메뉴·도구창·팝업의 **동작과 상태 전환**으로 대조했다. 각 공식 URL과 수용 기준은 [JSON 원장](idea-view-customization-20261202.json)에 있다. 원본 설치본 클릭과 Rocketbrain 동작 검증은 이 문서에서 0건이다.',
  '',
  '| 요구 | 연결 | 공식 근거 | 설치본에서 확인할 결과 |', '| --- | --- | --- | --- |',
  ...flows.map(flow=>`| ${flow.name} | ${flow.relatedIds.join(', ')} | ${flow.pageNumbers.map(n=>`[${byNumber.get(n).title}](${byNumber.get(n).url})`).join(' · ')} | ${flow.checkpoints.join(' / ')} |`),
  '',
  '원본 문서가 종료·재시작 뒤 복원 상태를 확정하지 않은 화면은 설치본 직접 검증 관문으로 남겼다. 메뉴·툴바 액션 구성은 Quick Lists 팝업과 별개다. 플러그인의 설치·비활성은 화면의 메뉴와 도구창 노출 조건에 연결해 검증한다.',
  ''
].join('\n');
fs.writeFileSync(path.join(docs,'idea-view-customization-20261202.md'),body);

index.schemaVersion=4;
const priorBodyNumbers=new Set([...read(path.join(docs,'idea-official-body-review-20261202.json')).entries,...read(path.join(docs,'idea-official-provisional-body-review-20261202.json')).entries].map(x=>x.number));
const overlap=pages.filter(x=>priorBodyNumbers.has(x.number)).length;
index.bodyReviewedCount=593+pages.length-overlap;
index.scope=`All 27 categories and 1244 official 2026.3 topic titles; ${index.bodyReviewedCount} official page bodies screened across three batches`;
if(!index.classificationNote.includes('A focused 18-page View/Appearance'))index.classificationNote+=' A focused 18-page View/Appearance/Tool Windows/Plugins body review records state-transition acceptance checkpoints, without installed-product observation.';
index.viewCustomizationReview='docs/idea-view-customization-20261202.json';
index.viewCustomizationPageCount=18;
index.entries=index.entries.map(e=>{
  const ids=pageMap[e.number];if(!ids)return e;
  const result={...e,relatedIds:ids,viewFlowIds:flows.filter(x=>x.pageNumbers.includes(e.number)).map(x=>x.id),viewBodySha256:byNumber.get(e.number).bodySha256};
  if(e.number===916){result.class='new-candidate';result.basis='Official Menus and Toolbars settings body; distinct action-customization workflow';result.depth='official-body-actions-and-settings-passages';}
  if(e.number===167){result.class='new-candidate';result.basis='Official Menus and Toolbars body supports View toggles, Quick Lists, and distinct menu/toolbar action customization';result.depth='official-body-actions-and-settings-passages';}
  return result;
});
index.classCounts=Object.fromEntries([...new Set(index.entries.map(x=>x.class))].sort().map(v=>[v,index.entries.filter(x=>x.class===v).length]));
index.categoryCounts=[...new Set(index.entries.map(x=>x.category))].map(category=>({category,count:index.entries.filter(x=>x.category===category).length,classes:Object.fromEntries([...new Set(index.entries.filter(x=>x.category===category).map(x=>x.class))].sort().map(v=>[v,index.entries.filter(x=>x.category===category&&x.class===v).length]))}));
write(indexFile,index);

const earlier=gap.candidates.filter(x=>+x.id.slice(-3)<=117);
if(earlier.length!==117)throw new Error(`Expected 117 existing candidates, got ${earlier.length}`);
gap.candidates=[...earlier,{id:'IDEA-OFFICIAL-GAP-118',workflow:'메인 메뉴·툴바 액션 구성',priority:'P1',officialUrls:[byNumber.get(167).url,byNumber.get(916).url],relatedRows:['IDEA-001','IDEA-113'],whySeparate:'View 요소 표시 토글 및 Quick Lists 팝업과 달리 사용자가 메뉴와 메인 툴바의 명령, 구분선, 순서, 아이콘을 바꾸는 별도 설정 흐름이다.',conditions:'원본 본문에 별도 플러그인 전제는 없다. 사용자가 변경한 메뉴·툴바 배치의 재시작 지속 여부는 설치본에서 확인한다.',acceptanceCheckpoints:flows.find(x=>x.id==='IDEA-UI-VIEW-08').checkpoints,reviewEvidence:'official-2026.3-page-body',directInstalledObservation:false,rocketbrainParityVerified:false}];
gap.viewCustomizationReview='docs/idea-view-customization-20261202.json';
gap.viewCustomizationBodyReviewedCount=18;
gap.deduplication.candidateRecords=118;
gap.deduplication.independentFlowGroupsAmongRecords=113;
gap.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements=108;
gap.deduplication.viewActionCustomization='IDEA-OFFICIAL-GAP-118 is distinct from IDEA-GAP-QUICK-LISTS-001; the shared Menus and Toolbars page supports both workflows.';
gap.notYetScreenedDeeply=[`${1244-index.bodyReviewedCount} other index pages retain first-pass title/exact-URL mapping; some body-screened links also await procedure-level review.`, 'No original installed IntelliJ UI flow or Rocketbrain parity was checked in this documentation pass.'];
write(gapFile,gap);

for(const [id,accepted] of [
  ['IDEA-001',flows.filter(x=>x.relatedIds.includes('IDEA-001')).map(x=>({flowId:x.id,entry:x.entry,checkpoints:x.checkpoints,persistence:x.persistence}))],
  ['IDEA-112',flows.filter(x=>x.relatedIds.includes('IDEA-112')).map(x=>({flowId:x.id,entry:x.entry,checkpoints:x.checkpoints,persistence:x.persistence}))],
  ['IDEA-114',flows.filter(x=>x.relatedIds.includes('IDEA-114')).map(x=>({flowId:x.id,entry:x.entry,checkpoints:x.checkpoints,persistence:x.persistence}))],
]){
  const row=inventory.rows.find(x=>x.id===id);
  if(!row)throw new Error(`Missing ${id}`);
  row.official2026_3ViewAcceptance={source:'docs/idea-view-customization-20261202.json',directInstalledObservation:false,flows:accepted};
}
write(inventoryFile,inventory);
console.log(JSON.stringify({officialPages:pages.length,flows:flows.length,candidates:gap.candidates.length,netNewGroups:gap.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements,all1244:index.classCounts},null,2));
