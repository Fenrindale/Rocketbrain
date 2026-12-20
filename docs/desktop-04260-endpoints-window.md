# Desktop 0.426.0: Endpoints 도구 창

IntelliJ IDEA 모드에서 View ▸ Tool Windows ▸ Endpoints가 켜지고, 오른쪽에 Endpoints 도구 창이 열린다. 원본이 명세 파일 없는 프로젝트에서 보여 준 빈 창을 그대로 그린다. 위에 Module, Type, Framework 거르개와 눈 모양 보기 설정, 검색 칸이 있고, 가운데에 명세를 더하면 생기는 일이, 아래에 HTTP Client 부분이 있다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 둘에서 2026-12-20에 보았다. 하나는 기존 Java 프로젝트 ps-observe, 다른 하나는 Spring Web 라이브러리와 컨트롤러 두 개를 둔 내 프로젝트 ep-observe다. 원본 사진에는 프로젝트 경로가 보여 싣지 않는다.

- View ▸ Tool Windows ▸ Endpoints를 누르자 오른쪽에 창이 열렸다. 열기 전 오른쪽 막대에는 Notifications와 Coverage 단추만 있었고, 연 뒤에는 Notifications 바로 아래에 Endpoints 단추가 생겼다.
- 머리글은 이름 Endpoints, 초록 아이콘 단추 Configure OpenAPI Specifications…, Options(⋮), Hide 순서였다. Options 목록은 View Mode ▸, Move to ▸, Resize ▸, Remove from Sidebar, Help였다.
- 머리글 아래 왼쪽부터 Module ▾, Type ▾, Framework ▾ 단추가 있고 오른쪽 끝에 눈 모양 단추가 있었다. 그 아래에 돋보기가 있는 검색 칸이 있었다.
- Module 목록은 All(골라져 있음), Select..., External, 구분선, 프로젝트의 모듈 이름들이었다. Type 목록은 All, Select..., 구분선, API Definition. Framework 목록은 All, Select..., 구분선, AsyncAPI Specification, OpenAPI Specification이었다.
- 눈 모양 단추 목록은 제목 Layout 아래 Compact List Items(표시됨), Group by Module(표시됨), 제목 Filter 아래 Show From Libraries, Show From Tests였다.
- 목록 자리에는 링크 "Add OpenAPI specifications" 뒤에 " to enable:"이 붙은 줄, 그 아래 세 줄(URL 검색, URL 자동 완성, 요청 본문 자동 완성), 맨 아래에 물음표 아이콘과 도움말 링크 "OpenAPI specifications"가 있었다. 도움말 링크는 외부 웹 페이지라 누르지 않았다.
- 아래 부분에는 탭 HTTP Client(골라져 있음), OpenAPI, Documentation, Examples가 있고, Examples는 꺼져 있었다. 가운데에 "Select HTTP endpoints to view HTTP requests"가 있었다.
- Spring 컨트롤러가 있는 ep-observe에서도 창은 똑같이 비어 있었다. 이 격리 IDE에는 유료 라이선스가 없어 Spring 끝점이 목록에 오르지 않은 것으로 보인다.
- Configure OpenAPI Specifications…는 Settings의 Languages & Frameworks ▸ OpenAPI Specifications 쪽을 열었다. Cancel로 닫았다.

## 바뀐 것

- desktop/workbench/rocketbrainEndpointsWindow.ts(새 파일): 거르개 단추, 눈 모양 단추, 검색 칸, 빈 목록 안내, 아래 탭 부분을 그리고, 머리글 Options 앞에 Configure OpenAPI Specifications… 단추를 둔다.
- desktop/workbench/rocketbrainTitlebar.ts: IntelliJ IDEA 모드의 오른쪽 도구 창 Endpoints를 더한다. 단추는 Notifications 바로 아래이고, 처음 연 뒤에 보인다.
- desktop/workbench/rocketbrainToolWindowLayouts.ts: Endpoints의 Options 목록(공통 줄과 Help)과, 열어 본 뒤에 막대에 서는 창 목록에 Endpoints를 더한다.
- desktop/extension-profile.cjs: 오른쪽 보조 막대의 컨테이너 rocketbrain-endpoints와 보기 rocketbrain.endpoints. DataGrip 모드에는 없다.
- desktop/patch-workbench.cjs: 새 파일을 빌드에 넣는다.
- scripts/source-patch-manifest.cjs, scripts/verify-source-contributions.cjs, test/verify-source-contributions.test.cjs: 빌드가 확인하는 복사 파일 목록에 새 파일을 넣는다. 처음 0.426.0 빌드(실행 50604220095)는 이 목록이 빠져 실패했다.
- desktop/workbench/rocketbrainWorkbench.css: 창의 모양.

## 원본과 다른 점과 내가 정한 것

- Rocketbrain에는 OpenAPI·AsyncAPI 명세를 읽는 기능이 없고, 원본도 이 상태에서 끝점을 하나도 보이지 않았다. 그래서 목록은 늘 빈 안내를 보인다. Rocketbrain에 따로 있는 Spring 끝점 찾기는 이 창에 넣지 않았다. 원본에서 Spring 끝점이 이 창에 오르는 것을 보지 못했기 때문이다.
- 세 거르개 목록에서 All만 고를 수 있다. 다른 줄은 걸러 낼 끝점이 없어 꺼 두었다. Module 목록의 모듈 이름은 프로젝트의 모듈을 읽어 채운다.
- 눈 모양 목록의 네 줄은 표시를 바꾸고 그 값을 기억하지만, 목록이 비어 있으니 보이는 것은 바뀌지 않는다.
- 검색 칸은 입력만 받는다. 찾을 끝점이 없다.
- "Add OpenAPI specifications" 링크와 머리글 단추는 Rocketbrain의 Settings ▸ Languages & Frameworks ▸ OpenAPI Specifications 쪽을 연다. 원본의 도움말 링크는 웹 페이지를 열므로 꺼진 글자로만 둔다.
- 아래 부분의 HTTP Client 탭만 골라져 있고 나머지 탭은 꺼 두었다. 원본에서는 Examples만 꺼져 있었지만, 고를 끝점이 없으면 OpenAPI와 Documentation에도 보일 것이 없다.
- 오른쪽 막대의 단추 아이콘은 Rocketbrain의 것을 쓴다.

## 시험

- test/desktop-endpoints-window.test.js: 거르개 목록의 줄과 꺼진 줄, 눈 모양 목록의 표시와 기억, 빈 창의 안내 줄과 아래 탭, 머리글 단추의 자리, 두 링크가 여는 설정 쪽, 도움말 링크가 아무것도 열지 않는 것.
- test/desktop-workbench.test.js, test/desktop-workbench-more-tool-windows.test.js: 오른쪽 막대의 순서(Notifications 다음 Endpoints), 열기 전에는 단추가 숨는 것, More 목록에서 Endpoints가 켜진 것, Switcher에 Endpoints가 오는 것.
- test/desktop-extension-profile.test.js: 오른쪽 보조 막대 컨테이너와 보기의 조건.

## 설치본 결과

Windows 설치본 0.426.0(커밋 2c5adb2a)을 프로필 s160으로 띄워 IntelliJ IDEA 모드에서 Endpoints 도구 창을 확인했다.

- IntelliJ IDEA 모드(qa-0404/ps): 열기 전 오른쪽 막대에는 Notifications와 Database 단추가 있었다. View ▸ Tool Windows ▸ Endpoints를 누르자 오른쪽에 Endpoints 창이 열렸고, Notifications 바로 아래에 Endpoints 단추가 생겼다.
- 머리글에 마우스를 올리면 Configure OpenAPI Specifications…(초록 톱니), Options for Endpoints, Hide 단추가 보였다. Options 목록은 View Mode, Move to, Resize, 구분선, Remove from Sidebar, 구분선, Help로 원본 사진과 같았다.
- Module 목록은 All(골라짐), Select...(꺼짐), External(꺼짐), 구분선, 모듈 ps-tests(꺼짐)였다. Type 목록은 All, Select..., 구분선, API Definition. Framework 목록은 All, Select..., 구분선, AsyncAPI Specification, OpenAPI Specification. 눈 모양 목록은 Layout 아래 Compact List Items(표시)와 Group by Module(표시), Filter 아래 Show From Libraries와 Show From Tests였다.
- "Add OpenAPI specifications" 링크와 머리글 톱니 단추는 모두 Settings의 Languages & Frameworks › OpenAPI Specifications 쪽을 열었다. Cancel로 닫았다.
- 원본과 달랐던 것: 오른쪽 막대의 좁은 너비(약 255px)에서 "Add OpenAPI specifications"가 링크 색이 아니라 둘레 글자와 같은 회색이었고, 아래 탭 HTTP Client가 두 줄로 꺾였으며, Examples 탭과 눈 모양 단추가 오른쪽 끝에서 잘렸다. 아래 안내 "Select HTTP endpoints to view HTTP requests"는 가운데가 아니라 왼쪽 끝에 붙었다. 원본 창은 화면의 약 3분의 1 너비로 열렸고 글이 가운데에 있었다. 0.427.0에서 고친다.
- 주 메뉴 세기는 IntelliJ IDEA 424/102, DataGrip 256/63이다(합계 676). 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 36개(View ▸ Tool Windows ▸ Endpoints가 빠짐), DataGrip 26개다.
- 주 메뉴의 켜진 행은 Java 424개(꺼짐 102), Database 256개(꺼짐 63)다. 두 모드를 합친 켜진 행은 676개로, 원본 메뉴 행 841개의 80.4%다.
