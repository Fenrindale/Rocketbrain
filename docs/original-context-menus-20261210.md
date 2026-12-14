# 컨텍스트 메뉴 기록

2026-12-10에 원본 두 제품과 Rocketbrain 0.165.0 r5에서 오른쪽 클릭 메뉴를 같은 방식으로 기록했다. 전수 관찰의 네 번째 단위다. 앞 단위는 [메인 메뉴](original-main-menu-20261210.md), [키맵](original-keymap-20261210.md), [편집기 상태별 메인 메뉴](original-editor-menus-20261210.md)다.

이번에는 자주 쓰는 네 곳만 기록했다. 도구 창 머리글, 결과 표, 탭 바 빈 곳 같은 나머지 자리는 다음 단위에서 기록한다.

## 관찰 조건

원본은 앞 단위와 같은 격리 프로필, 사용자 화면과 분리된 데스크톱, 관찰용 에이전트로 기록했다. 프로젝트도 앞 단위의 것을 그대로 썼다.

| 자리 | IntelliJ IDEA 2026.3 | DataGrip 2026.3 |
| --- | --- | --- |
| 편집기 본문 | App.java 5행 `greeting` 위 | observe.sql 1행 `select` 위 |
| 편집기 탭 | App.java 탭 | observe.sql 탭 |
| 트리 1 | Project 창의 App.java | Database Explorer의 데이터 소스 observe@localhost (연결 안 함) |
| 트리 2 | Project 창의 src 폴더 | Files 창의 observe.sql |

선택한 글자는 없다. 메뉴를 연 뒤에는 하위 메뉴 항목만 눌러 열었고, 일반 항목은 누르지 않았다. 하위 메뉴는 3단계까지 열었다.

에이전트에 두 가지를 더했다.

- 트리에서 지금 보이는 행의 글자와 위치를 읽는다.
- 오른쪽 클릭은 단추를 놓을 때 메뉴를 띄우는 Windows 방식으로 보낸다. 이벤트는 마우스를 듣는 가장 가까운 컴포넌트로 보낸다. 처음에는 탭 글자 위의 라벨로 보내서 탭 메뉴가 뜨지 않았다.

Rocketbrain은 r5 설치본을 같은 분리 데스크톱에서 띄우고 CDP 마우스 입력으로 기록했다.

- Java 모드: 앞 단위와 같은 Java 프로젝트의 App.java. Project 트리는 src, main, java, demo를 펼친 뒤 App.java를 눌렀다.
- Database 모드: DataGrip 관찰 프로젝트를 복사해서 열었다. 처음 연 복사본에서는 데이터 소스가 보이지 않았다. Rocketbrain이 이 데이터 소스를 건너뛰었기 때문이다. 이 데이터 소스에는 사용자 이름이 없고 `working-dir` 값이 들어 있다. 그래서 사용자 이름을 넣고 `working-dir`를 뺀 복사본을 새로 열어 기록했다.

## 원본

| 자리 | IDEA 첫 단계 | IDEA 전체 | DataGrip 첫 단계 | DataGrip 전체 |
| --- | --- | --- | --- | --- |
| 편집기 본문 | 16 | 102 | 23 | 75 |
| 편집기 탭 | 16 | 27 | 18 | 28 |
| 트리 1 | 24 (App.java) | 88 | 18 (데이터 소스) | 108 |
| 트리 2 | 23 (src 폴더) | 72 | 25 (observe.sql) | 50 |

전체 수는 열린 하위 메뉴 안의 항목까지 센 것이다. 구분선은 세지 않았다. 비활성 하위 메뉴(IDEA의 Refactor > Migrate Packages and Classes)는 열리지 않았다. DataGrip의 New > Data Source 아래 드라이버별 4단계 메뉴 13개는 열지 않았다.

편집기 본문 메뉴는 두 제품의 앞부분이 같다.

- 순서: Show Context Actions(Alt+Enter) / Paste, Copy / Paste Special, Add to Agent Context, Column Selection Mode / Find Usages, Go To / Folding
- 선택한 글자가 없으면 Cut과 Copy는 나오지 않고 Paste만 나온다.
- 그 뒤로 IDEA는 Analyze, Rename…, Refactor, Generate…, Open In, Local History, Compare with Clipboard, Diagrams가 이어진다.
- DataGrip에는 Analyze가 없다. 대신 Save as Live Template…, Reformat Code, Run 'observe.sql', More Run/Debug, Explain Plan, Execute, Execute to File이 들어가고, 마지막에 Send to Workspace Console이 있다.

편집기 탭 메뉴도 거의 같다.

- 공통: Close, Close Other Tabs, Close All Tabs, Add to Agent Context, Copy Path/Reference…, Split Right, Split Down, Pin Tab, Open Tab in New Window(Shift+F4), Configure Editor Tabs…, Bookmarks, Override File Type, Open In, Local History, Rename File…
- IDEA에만 Convert Java to Kotlin이 있다.
- DataGrip에만 Shorten Tab Titles, Run 'observe.sql', More Run/Debug가 있다.

파일 트리 메뉴는 New, Cut, Copy, Copy Path/Reference…, Paste로 시작한다. IDEA Project 창과 DataGrip Files 창의 순서가 비슷하다.

- DataGrip Files 창은 맨 위에 Attach Directory to Project…가 있다.
- IDEA에는 Analyze, Optimize Imports, Mark File As, Convert Java to Kotlin이 더 있다.
- DataGrip에는 Inspect Code…, Exclude from Project, Run 'observe.sql', More Run/Debug가 더 있다.

IDEA 폴더 메뉴에는 파일 메뉴의 Override File Type, Open in Right Split, Convert Java to Kotlin이 없다. Mark File As 자리에는 Mark Directory As가 있다. Find in Files…(Ctrl+Shift+F)와 Replace in Files…(Ctrl+Shift+R)가 더 있다.

DataGrip 데이터 소스 메뉴는 Properties(Ctrl+Alt+Shift+S)로 시작한다. 그 아래로 New, Copy/Paste, Refresh, Deactivate, Rename…, Move, Set Color, Quick Documentation, Compare Schema Structure, Navigation, Introspection Level, Tools, Import/Export, Diagrams, DDL Mapping, Diagnostics, Remove Data Source…가 있다.

## 글자를 선택한 편집기

같은 날 두 원본에서 편집기 본문 메뉴를 한 번 더 기록했다. 같은 자리의 단어를 두 번 눌러 선택한 뒤 오른쪽 클릭했다. 다른 조건은 위와 같다.

두 제품 모두 다음이 달라진다.

- Paste 앞에 Cut(Ctrl+X)과 Copy(Ctrl+C)가 나온다.
- Find Usages 앞에 Find in Files(Ctrl+Shift+F)가 나온다.
- Folding 다음 묶음 뒤에 Search with Google이 따로 한 묶음으로 나온다.
- Copy / Paste Special에 Copy as Plain Text가 더해진다.
- Open In에서 Explorer와 Terminal이 빠진다.

IDEA는 Analyze 하위 메뉴가 빠진다. DataGrip은 Reformat Code 뒤에 Edit as Table...이 한 묶음으로 나오고, Execute 다음에 Execute Selection as Single Statement가 더해진다.

| 자리 | IDEA 첫 단계 | DataGrip 첫 단계 |
| --- | --- | --- |
| 선택 없음 | 16 | 23 |
| 단어 선택 | 19 | 29 |

## 두 번째 단위: 거터, 탭 바, 도구 창

같은 날 같은 조건으로 다섯 자리를 더 기록했다.

| 자리 | 누른 곳 | IDEA 첫 단계 / 전체 | DataGrip 첫 단계 / 전체 |
| --- | --- | --- | --- |
| 편집기 거터 | 앞 기록과 같은 줄의 줄 번호 | 6 / 14 | 6 / 14 |
| 탭 바 빈 곳 | 마지막 탭 오른쪽 빈 곳 | 메뉴 없음 | 메뉴 없음 |
| 도구 창 단추 | IDEA는 왼쪽 막대의 Project, DataGrip은 위쪽 도구 막대의 Database Explorer | 3 / 9 | 2 / 8 |
| 도구 창 머리글 | 도구 창 제목 | 17 / 53 | 7 / 23 |
| 머리글의 Options 단추 | 왼쪽 클릭 | 11 / 47 | 8 / 24 |

- 거터 메뉴는 두 제품이 같다. Add Bookmark(F11), Add Mnemonic Bookmark…(Ctrl+F11) / Soft-Wrap, Configure Soft Wraps… / Appearance / Configure Gutter Icons… 순서다. Appearance에는 Show Line Numbers, Breakpoints Over Line Numbers, Show Indent Guides, Show Sticky Lines, Breadcrumbs가 있다.
  - 2026-12-14에 고쳐 적음: 위 기록은 포인터가 그 줄에 올라가기 전에 누른 것이다. 포인터가 줄 위에 있으면 IDEA는 중단점을 둘 수 있는 줄에서 Add Breakpoint, Add Conditional Breakpoint…, Add Logging Breakpoint…를 맨 앞에 보이고, Git 프로젝트에서는 Annotate with Git Blame이 그다음 묶음이다(`docs/desktop-02940-inlay-hints.md`).
- 탭 바의 빈 곳을 오른쪽 클릭하면 두 제품 모두 아무 메뉴도 뜨지 않는다.
- IDEA의 도구 창 단추 메뉴는 Hide / Move to / Show Tool Window Names다. DataGrip 2026.3은 도구 창 단추를 창 위쪽 도구 막대에 두고, 메뉴는 Unpin / Move to다.
- IDEA Project 창 머리글 메뉴는 Close All Tabs, Close Other Tabs / Select Next Tab(Alt+Right), Select Previous Tab(Alt+Left), Show List of Views(Alt+Down) 뒤에 Options 단추 메뉴가 이어지고, Hide(Shift+Escape)가 더해진다. Options 단추 메뉴는 Behavior, Appearance, Sort By, Edit Scopes… / Speed Search(Ctrl+F) / Group Tabs, View Mode, Move to, Resize / Remove from Sidebar / Help다.
- DataGrip Database Explorer 머리글 메뉴는 Speed Search(Ctrl+F) / View Mode, Move to, Resize / Remove from Sidebar / Hide(Shift+Escape) / Help다. Options 단추 메뉴는 앞에 Autoscroll from Editor / Show Query Console Toolbar가 있고 Hide가 없다.
- View Mode는 Dock Pinned, Dock Unpinned, Undock, Float, Window, Move to는 Left Top, Left Bottom, Bottom Left, Bottom Right, Right Bottom, Right Top이다. 지금 자리인 Left Top은 비활성이다. Resize는 Stretch to Left/Right/Top/Bottom과 Maximize Tool Window(Ctrl+Shift+')다.

## Rocketbrain 0.165.0과 비교

항목 이름으로만 비교했다. 끝의 "…"와 "..."는 같은 것으로 봤다. 이름이 같다고 동작이 같다는 뜻은 아니다.

| 자리 | 원본 첫 단계 | Rocketbrain 첫 단계 | 같은 이름 | 원본 전체 | Rocketbrain 전체 |
| --- | --- | --- | --- | --- | --- |
| IDEA 편집기 / Java 모드 | 16 | 24 | 4 | 102 | 86 |
| IDEA 탭 / Java 모드 | 16 | 19 | 3 | 27 | 28 |
| IDEA Project 파일 / Java 모드 | 24 | 9 | 1 | 88 | 9 |
| IDEA Project 폴더 / Java 모드 | 23 | 5 | 0 | 72 | 5 |
| DataGrip 편집기 / Database 모드 | 23 | 18 | 2 | 75 | 33 |
| DataGrip 탭 / Database 모드 | 18 | 21 | 3 | 28 | 30 |
| DataGrip 데이터 소스 / Database 모드 | 18 | 10 | 3 | 108 | 13 |
| DataGrip Files 파일 / Database 모드 | 25 | 2 | 1 | 50 | 2 |

편집기 본문 메뉴

- Rocketbrain 메뉴는 Code OSS 편집기 메뉴에 Rocketbrain 명령을 붙인 것이다. Go to Definition, Go to References, Peek, Find All References, Change All Occurrences, Format Document가 있다.
- 원본 첫 줄의 Show Context Actions(Alt+Enter)가 없다. Copy / Paste Special, Column Selection Mode, Find Usages, Go To, Folding, Generate…, Open In, Local History, Diagrams도 없다.
- Rocketbrain은 선택한 글자가 없어도 Cut과 Copy를 보여 준다.
- Java 모드에는 Inspect Java Source Build Target, Show Bytecode, Java Tests, Run Current Java Context(Shift+F10), Debug Current Java Context(Shift+F9)가 있다. 원본 편집기 메뉴에는 없는 항목이다.
- Database 모드에는 Execute, Explain Plan, Execute to File, Run 'observe.sql'이 없다. 대신 Query와 SQL Navigate 하위 메뉴가 있다.

편집기 탭 메뉴

- 두 모드 모두 Code OSS 탭 메뉴다. Close Others, Close to the Right, Close Saved, Keep Open, Pin, Split & Move, Reveal in File Explorer, Reopen Editor With...가 있다.
- 원본과 이름이 같은 항목은 Close, Split Right, Configure Editor Tabs… 세 개다.

트리 메뉴

- Java 모드 Project 파일 메뉴는 9개이고 하위 메뉴가 없다. New, Cut, Copy, Paste, Rename…, Delete…, Refactor, Find Usages가 없다.
- Java 모드 Project 폴더 메뉴는 5개다. 원본의 New 하위 메뉴 대신 New Project Item(Alt+Insert)이 있다.
- Database 모드 데이터 소스 메뉴는 10개다. 맨 위에 Review Database TLS Trust and Reconnect가 있다. Properties와 Deactivate에 해당할 법한 항목은 Data Source Properties, Deactivate Data Source라는 다른 이름으로 있다. New, Refresh, Rename…, Set Color, Compare Schema Structure, Navigation, Introspection Level, Tools, Import/Export, Diagrams, DDL Mapping은 없다.
- Database 모드 Files 파일 메뉴는 Exclude File from Project Analysis와 Copy... 두 개뿐이다.

DataGrip이 만든 데이터 소스 파일을 Rocketbrain이 그대로 가져오지 못한 것도 이번에 확인했다. 사용자 이름이 없거나 `working-dir` 값이 있으면 건너뛴다.
