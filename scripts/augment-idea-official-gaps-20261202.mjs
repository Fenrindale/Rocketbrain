import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const gapFile = path.join(root, 'docs/idea-official-gap-triage-20261202.json');
const reviewFile = path.join(root, 'docs/idea-official-body-review-20261202.json');
const gap = JSON.parse(fs.readFileSync(gapFile, 'utf8'));
const review = JSON.parse(fs.readFileSync(reviewFile, 'utf8'));
const byNumber = new Map(review.entries.map(x => [x.number, x]));
const specs = [];
const add = (n, priority, workflow, numbers, relatedRows, conditions, checks) => specs.push({ n, priority, workflow, numbers, relatedRows, conditions, checks });

add(42,'P2','Gant 스크립트·타깃 실행',[36,41,57],['IDEA-047','IDEA-073'],'Gant 및 Groovy/Grails 프로젝트가 필요하다.',['Project에서 .gant 생성','스크립트와 개별 target의 임시 실행 구성 선택','Run 출력과 구성 저장 확인']);
add(43,'P1','정적 메서드를 인스턴스 메서드로 변환',[69],['IDEA-028','IDEA-033'],'변환 가능한 Java 메서드와 대상 매개변수 타입이 필요하다.',['Refactor 진입과 대상 인스턴스 선택','호출부 미리보기·충돌 확인','메서드와 호출부 변경·undo 확인']);
add(44,'P1','필드·메서드·매개변수를 새 클래스로 추출',[74],['IDEA-025','IDEA-026','IDEA-033'],'선택한 멤버와 사용처를 안전하게 분석해야 한다.',['Extract Into Class 진입','대상 멤버·새 클래스·위임 선택','생성 파일·참조 갱신·undo 확인']);
add(45,'P1','Superclass 추출',[77],['IDEA-031','IDEA-032','IDEA-033'],'상속 변경의 충돌을 검토해야 한다.',['클래스에서 Extract Superclass 진입','이름·멤버·가시성 선택과 미리보기','새 상위 클래스·하위 참조·undo 확인']);
add(46,'P2','Boolean 의미 반전 리팩터링',[83],['IDEA-029','IDEA-033'],'Boolean 선언과 관련 참조가 분석 가능해야 한다.',['Invert Boolean 진입','이름·사용처·충돌 검토','조건식과 호출부 변화·undo 확인']);
add(47,'P1','내부 클래스·인스턴스 메서드를 static으로 변환',[84],['IDEA-028','IDEA-033'],'인스턴스 상태 접근은 별도 처리 또는 충돌 안내가 필요하다.',['Make Static 진입','필요한 인스턴스 매개변수와 사용처 검토','선언·호출부·undo 확인']);
add(48,'P2','클래스·패키지 마이그레이션 규칙 적용',[85],['IDEA-024','IDEA-033'],'매핑 규칙과 라이브러리 버전이 필요하다.',['Refactor > Migrate 진입','기존·신규 클래스 또는 패키지 매핑 선택','대상 범위 미리보기와 일괄 undo 확인']);
add(49,'P2','생성자를 팩터리 메서드로 치환',[93],['IDEA-035','IDEA-033'],'생성자 가시성과 호출부를 분석해야 한다.',['Replace Constructor with Factory Method 진입','메서드 이름·위치·호출부 선택','팩터리와 호출부 변경·undo 확인']);
add(50,'P2','상속을 위임으로 치환',[94],['IDEA-032','IDEA-033'],'상속 계층과 생성자 사용을 분석해야 한다.',['Replace Inheritance with Delegation 진입','위임 필드·메서드 선택과 충돌 검토','계층·호출부 변경·undo 확인']);
add(51,'P2','가능한 참조를 인터페이스 타입으로 치환',[97],['IDEA-031','IDEA-033'],'인터페이스가 필요한 메서드를 제공해야 한다.',['Use Interface Where Possible 진입','변경 범위·충돌 미리보기','선언·사용처 타입 변경·undo 확인']);
add(52,'P1','기존 모듈에 프레임워크 Facet 추가',[108],['IDEA-051','IDEA-068','IDEA-071'],'프레임워크별 Facet은 플러그인·구독 조건을 따른다.',['Project Structure > Facets 또는 Add Framework Support 진입','모듈·라이브러리·설정 선택','모델 파일·프로젝트 트리·재열기 결과 확인']);
add(53,'P2','소스 파일·선택 영역을 HTML로 내보내기',[114],['IDEA-002','IDEA-010'],'내보낼 파일 또는 선택 영역이 필요하다.',['Export to HTML 진입','범위·출력 경로·문법 색상 선택','생성 HTML 열기와 취소 확인']);
add(54,'P2','파일·선택 영역 인쇄 및 PDF 저장',[129],['IDEA-002','IDEA-010'],'OS 인쇄 대화창 또는 PDF 출력이 필요하다.',['Print 진입과 범위 선택','미리보기·프린터/PDF·취소','생성 문서의 페이지·텍스트 확인']);
add(55,'P1','접근성·스크린리더 설정',[150],['IDEA-001','IDEA-112'],'OS 스크린리더 지원 조건은 플랫폼별로 확인해야 한다.',['첫 실행 감지 또는 Settings 진입','키보드 초점·화면 낭독·색상·글꼴 설정','대화창·도구창에서 변경 결과 확인']);
add(56,'P2','UI 언어·지역 변경',[164],['IDEA-001','IDEA-112'],'번들 언어팩과 OS 언어에 따라 선택지가 달라진다.',['Language and Region 설정 진입','언어·지역 선택과 재시작','메뉴·대화창·설정의 적용 결과 확인']);
add(57,'P1','알림 표시·기록·설정',[170],['IDEA-001'],'이벤트별 알림 제공 여부를 확인해야 한다.',['상태 이벤트에서 알림 표시','Notifications 도구창 기록 열기','종류별 끄기·복원·재시작 후 설정 확인']);
add(58,'P2','프로젝트 경로 변수 관리',[171],['IDEA-071','IDEA-112'],'공유 설정의 절대 경로를 치환할 때 필요하다.',['Path Variables 설정 진입','이름·경로 추가·수정·삭제','프로젝트 재열기와 미해결 변수 안내 확인']);
add(59,'P0','애플리케이션 업데이트 확인·적용',[422],['IDEA-001','IDEA-112'],'Rocketbrain은 별도 GitHub Releases 업데이트 정책을 적용한다. JetBrains 배포 체계를 복제하지 않는다.',['Help 업데이트 확인 진입','채널·버전·릴리스 정보·다운로드 상태','재시작·실패·롤백 또는 복구 결과 확인']);
add(60,'P2','IntelliJ 프로젝트를 Eclipse 형식으로 내보내기',[408],['IDEA-OFFICIAL-GAP-026'],'Eclipse Integration 플러그인 활성화가 필요하다. 가져오기와 별개다.',['File > Export > Project to Eclipse 진입','모듈·라이브러리 옵션과 제한 표시','project/classpath 산출물과 취소 확인']);
add(61,'P2','IDE 명령행 진입점',[432,444,449,460,463,467],['IDEA-002','IDEA-010','IDEA-038'],'CLI 실행 파일과 OS별 인수 처리가 필요하다.',['파일 열기·위치 지정·diff·merge 명령 실행','format·inspect·plugin 설치 명령 실행','종료 코드·출력·실패 상태 확인']);
add(62,'P2','외부 Language Server 연결·파일 매핑',[454],['IDEA-007','IDEA-015','IDEA-036'],'원본은 번들 LSP Connection Manager를 사용하며 실제 지원은 서버 기능에 따른다.',['Language Servers 설정 진입','서버 명령·파일 패턴·시작/중지','완성·진단·탐색과 서버 오류 표시 확인']);
add(63,'P2','TextMate 문법 번들 가져오기',[474],['IDEA-010','IDEA-106'],'원본의 TextMate Bundles 플러그인은 번들이다.',['Editor > TextMate Bundles 진입','사용자 번들 가져오기·파일 확장자 매핑','강조 표시와 제거·재시작 후 상태 확인']);
add(64,'P1','Spring 예약 작업·cron 지원',[592],['IDEA-053','IDEA-056','IDEA-065'],'Cron Expressions 플러그인 및 Spring 프로젝트 조건을 확인한다.',['@Scheduled cron 설명·완성·검사','메서드 실행/트리거 진입과 결과','잘못된 cron·비활성 Bean 처리 확인']);
add(65,'P1','Thymeleaf 템플릿 편집·미리보기',[616],['IDEA-053','IDEA-065','IDEA-108'],'번들 Thymeleaf 플러그인과 Ultimate 기능 범위를 구분한다.',['템플릿 속성·표현식 완성 및 참조 탐색','Spring 모델과 템플릿 연결','브라우저 프로토타입 미리보기·오류 확인']);
add(66,'P2','XML에서 DTD 생성·XSD 변환',[655],['IDEA-036','IDEA-108'],'유효한 XML 입력이 필요하다.',['Tools > XML Actions > Generate DTD 진입','생성 위치와 DTD 내용 확인','DTD to XSD 변환과 실패·undo 확인']);
add(67,'P2','HTML·XML 전체 구조 검증',[688],['IDEA-036','IDEA-038'],'스키마와 문서 유형에 따라 검증 범위가 달라진다.',['편집 중 기본 진단과 전체 검증 진입','스키마·문서 유형 지정','검사 결과 창에서 위치 이동·재검증 확인']);
add(68,'P2','Java shebang 스크립트 실행',[720],['IDEA-042','IDEA-073'],'원본은 번들 Shell Script 플러그인과 Java 11 이상이 필요하다. Windows 동작은 별도 확인한다.',['확장자 없는 스크립트 인식','실행 구성·JDK·인자 선택','Run 출력·오류·재실행 확인']);
add(69,'P2','웹 패키지·작업 러너 통합',[1102,1116,1117,1152,1186,1189],['IDEA-106','IDEA-107'],'Node/npm/pnpm/Yarn, Grunt/Gulp, Vite/Webpack 등은 프로젝트 의존성에 따른다.',['package/tasks 탐색기와 명령 선택','스크립트 실행·중지·출력','설정 파일 변경 후 작업 목록 갱신 확인']);
add(70,'P2','웹 린터·포맷터 통합',[1103,1112,1130,1134,1135,1157,1174],['IDEA-010','IDEA-036','IDEA-108'],'도구별 설치·설정 파일·Ultimate 범위를 확인한다.',['ESLint/JSHint/JSLint/Stylelint/Prettier 구성','편집 중 진단·빠른 수정·저장 시 포맷','도구 부재·잘못된 설정 오류 확인']);
add(71,'P2','JavaScript 테스트 프레임워크 실행·디버깅',[1132,1136,1137,1144,1159,1178,1187],['IDEA-084','IDEA-085','IDEA-106'],'Jest/Mocha/Karma/Vitest 등 외부 패키지와 Ultimate 플러그인 조건을 확인한다.',['테스트 탐지와 gutter·문맥 메뉴 진입','단일/전체 실행·디버그·재실행','결과 트리·실패 diff·커버리지 확인']);
add(72,'P3','CSS·JavaScript 압축 산출물 생성',[1142,1143],['IDEA-010','IDEA-108'],'프로젝트 minifier 또는 파일 감시기가 필요하다.',['minifier 설정과 원본 파일 선택','압축 산출물 생성 위치·변경 감지','원본 보존·오류·중지 확인']);
add(73,'P2','Next.js 프로젝트·라우트 개발',[1147],['IDEA-106','IDEA-107'],'Next.js와 Node 프로젝트 의존성 및 Ultimate 범위를 확인한다.',['새/기존 Next.js 프로젝트 진입','라우트·구성 완성·탐색','개발 서버 실행·디버그 결과 확인']);
add(74,'P2','Nuxt 프로젝트·라우트 개발',[1153],['IDEA-106','IDEA-107'],'Nuxt와 Node 프로젝트 의존성 및 Ultimate 범위를 확인한다.',['새/기존 Nuxt 프로젝트 진입','페이지·구성 완성·탐색','개발 서버 실행·디버그 결과 확인']);
add(75,'P2','Tailwind CSS 클래스 지원',[1177],['IDEA-107','IDEA-108'],'Tailwind 설정과 프로젝트 패키지에 따라 동작한다.',['설정 파일·클래스 인식','완성·문서·색상 미리보기','오류 강조와 구성 변경 후 재분석 확인']);
add(76,'P2','저작권 프로필과 파일 헤더 적용',[1198],['IDEA-014','IDEA-038'],'프로젝트 파일 형식별 주석 규칙이 필요하다.',['Copyright 프로필·범위 설정','새/기존 파일에 헤더 적용','중복 방지·미리보기·undo 확인']);
add(77,'P1','Java 문자열 국제화와 Resource Bundle 편집',[1210,1214,1224,1229],['IDEA-036','IDEA-037','IDEA-056'],'Java 프로젝트와 locale별 properties 파일이 필요하다.',['hard-coded 문자열 검사·i18nize 진입','키·번들·locale 선택과 코드 치환','bundle 편집·누락 번역 진단·undo 확인']);
add(78,'P3','텍스트 기본 방향 설정',[1240],['IDEA-001','IDEA-108'],'RTL 언어 파일 또는 토큰이 필요하다.',['편집기 텍스트 방향 설정 진입','LTR/RTL 렌더링과 caret 이동','재열기 후 설정 유지 확인']);

if (specs.length !== 37 || new Set(specs.map(x => x.n)).size !== 37) throw new Error('37 candidate specs expected');
const additions = specs.map(spec => {
  const pages = spec.numbers.map(n => byNumber.get(n));
  if (pages.some(x => !x || x.verdict !== 'new-candidate' || !x.relatedIds.includes(`IDEA-OFFICIAL-GAP-${String(spec.n).padStart(3,'0')}`))) throw new Error(`Candidate source mismatch ${spec.n}`);
  return {
    id: `IDEA-OFFICIAL-GAP-${String(spec.n).padStart(3,'0')}`,
    workflow: spec.workflow,
    priority: spec.priority,
    officialUrls: pages.map(x => x.officialUrl),
    relatedRows: spec.relatedRows,
    whySeparate: [...new Set(pages.map(x => x.decisionReason))].join(' '),
    conditions: spec.conditions,
    acceptanceCheckpoints: spec.checks,
    reviewEvidence: 'official-2026.3-page-body',
    directInstalledObservation: false,
    rocketbrainParityVerified: false,
  };
});
const previous = gap.candidates.filter(x => +x.id.slice(-3) < 42);
if (previous.length !== 41) throw new Error(`Expected 41 existing candidates, got ${previous.length}`);
gap.candidates = [...previous, ...additions];
gap.bodyReview = 'docs/idea-official-body-review-20261202.json';
gap.bodyReviewedFromFormerUnknown = 255;
gap.method = gap.method.replace('The 255 formerly unresolved topic bodies were then downloaded, hashed, and classified by action/condition passages; this is still documentation triage.', 'The 255 formerly unresolved topic bodies were then downloaded, hashed, and screened by headings, opening text, and support conditions; selected procedures were read more deeply. This is still documentation triage.');
if (!gap.method.includes('The 255 formerly unresolved topic bodies')) gap.method += ' The 255 formerly unresolved topic bodies were then downloaded, hashed, and screened by headings, opening text, and support conditions; selected procedures were read more deeply. This is still documentation triage.';
gap.deduplication.candidateRecords = 78;
gap.deduplication.independentFlowGroupsAmongRecords = 73;
gap.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements = 68;
if (!gap.deduplication.note.includes('The second pass added 37 candidate groups')) gap.deduplication.note += ' The second pass added 37 candidate groups; grouped web tools and CLI operations contain multiple variants. These counts are planning units, not an exact count of individual product commands.';
gap.notYetScreenedDeeply = ['The other 989 topic pages retain their first-pass title/exact-URL mapping; the 356 provisional family links need body review, especially P0/P1.', 'No original installed IntelliJ UI flow or Rocketbrain parity was checked in this document audit.'];
gap.nextAuditAction = '기존 989개 제목 분류 중 잠정 매핑을 본문으로 재검증하고, 원본 설치본과 Rocketbrain에서 진입점·팝업·취소·결과를 순차 관찰한다.';
fs.writeFileSync(gapFile, `${JSON.stringify(gap, null, 2)}\n`);
console.log(JSON.stringify({candidateRecords:gap.candidates.length,newIndependentGroups:gap.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements,added:additions.length},null,2));
