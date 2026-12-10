# Desktop 0.172.0 원본 키 연결과 도구 창 머리글

0.172.0은 원본 키맵 기록에 있지만 Rocketbrain에서 아무 일도 하지 않던 키 가운데, Code OSS에 같은 동작이 있는 키를 그 동작에 잇는다. 0.171.0 설치본에서 찾은 도구 창 결함도 고친다.

## 기준

원본 키맵 기록(research/captures/original-keymap-20261210)과 Rocketbrain 키맵을 모드별로 맞대어 본다(research/original-observer/keymap-mode-coverage.cjs). 키 하나에 Rocketbrain 명령이 하나라도 닿으면 닿은 키로 센다.

| | 0.171.0 | 0.172.0 |
| --- | --- | --- |
| IntelliJ IDEA 키 393개 중 명령에 닿는 키 | 278 | 309 |
| DataGrip 키 390개 중 명령에 닿는 키 | 274 | 303 |

결과 표 웹뷰 안에서 처리하는 키(Ctrl+Alt+N, Ctrl+Alt+D, Shift+Space 등)는 이 수에 들어가지 않는다.

## 새로 닿는 키

| 키 | 원본 동작 | Rocketbrain |
| --- | --- | --- |
| Ctrl+NumPad * 1–5 | Expand to Level 1–5 | 캐럿이 있는 접기 영역을 모두 접은 뒤 그 단계까지 편다 |
| Ctrl+Shift+NumPad * 1–5 | Expand All to Level 1–5 | 파일 전체를 편 뒤 그 아래 단계를 접는다 |
| Alt+Shift+\ | Call Inline Completion | 인라인 제안을 부른다 |
| Alt+] / Alt+[ | Next / Previous Inline Proposal | 인라인 제안이 보일 때 다음·이전 제안 |
| Alt+Shift+] / Alt+Shift+[ | Next / Previous Emmet Edit Point | Emmet 편집 지점 이동 |
| Ctrl+J (IntelliJ) | Insert Live Template… | 스니펫 넣기. DataGrip은 전부터 같았다 |
| Ctrl+Shift+` | Branches… | Git 브랜치 선택 |
| Ctrl+Alt+E (찾기 막대) | Search In Selection | 찾기 막대에서 선택 영역 안 찾기를 켜고 끈다 |
| Ctrl+Shift+F4 (터미널) | Close Active Tab | 터미널 탭을 닫는다 |
| Alt+Shift+R (IntelliJ) | Rerun Tests | 마지막 테스트 실행을 다시 한다 |
| Ctrl+Shift+P (IntelliJ Java 편집기) | Type Info | 캐럿 위치의 형식 정보를 보인다 |
| Ctrl+Alt+] / Ctrl+Alt+[ (DataGrip) | Next / Previous Project Window | 다음·이전 DataGrip 프로젝트 창. IntelliJ 모드에서는 IntelliJ 창끼리만 오간다 |

## 그 밖에 바뀐 점

- 결과 표에서 Ctrl+Alt+Shift+M은 원본처럼 선택한 칸을 Value Editor로 연다.
- Structure, Problems, Version Control, Maven 등 도구 창 메뉴의 Speed Search가 그 도구 창에 초점을 준 뒤 트리 찾기 상자를 연다. 0.171.0까지는 Project 창에서만 동작했다.

## 0.171.0 설치본에서 찾은 결함 수정

| 자리 | 0.171.0 | 0.172.0 |
| --- | --- | --- |
| 오른쪽 도구 창 막대 | 창 오른쪽 끝 42px을 덮어, 오른쪽에 열린 도구 창의 Options 단추와 내용 끝이 가려졌다. 오른쪽 도구 창을 닫으면 편집기 끝이 가려졌다 | 막대 옆의 도구 창이나 편집기는 막대 앞까지만 그린다 |
| 오른쪽·아래쪽 도구 창 머리글 | Code OSS의 탭 줄(Database Explorer, Maven, Gradle, Outline / Problems, Output, Terminal)이 보였다 | 원본처럼 열린 도구 창 이름만 보인다. 다른 도구 창은 도구 창 막대 단추로 연다 |
| DataGrip Files 머리글 빈 곳 오른쪽 클릭 | Code OSS 메뉴(Activity Bar Position, Move Secondary Side Bar Left 등) | 원본 기록의 머리글 메뉴 |
| Window > Layouts > Default | Restore Default Layout의 Shift+F12가 보였다 | 원본처럼 키가 없다 |

## 남은 차이

- Rocketbrain에 없는 기능의 키: AI Assistant, UML·다이어그램, 이미지 편집기, Kotlin 변환, XPath, 코드 리뷰, 커버리지 등.
- 창을 먼저 만들어야 하는 키: Ctrl+Alt+F12(파일 경로 팝업), Ctrl+Alt+Shift+L(Reformat File 창), Ctrl+Shift+S(DataGrip Copy 창).
- Ctrl+Shift+O(Sync Changes): Rocketbrain의 Maven·Gradle 다시 불러오기는 빌드 설정이 실행될 수 있어 먼저 확인 창을 띄운다. 원본은 바로 다시 불러온다.
- Ctrl+NumPad * 계열의 차이: Expand All to Level은 캐럿이 들어 있는 영역을 접지 않는다(Code OSS 동작).
- 결과 표의 Clone Column, Clear Sorting, Delete Selected Columns.
- 도구 창 막대 단추: 원본 IntelliJ IDEA는 이 프로젝트에서 왼쪽 위 Project, Structure, 왼쪽 아래 Services, Terminal, Problems, Version Control, 오른쪽 Notifications, Maven을 보인다. Rocketbrain은 Build, Run, Find, Documentation, Git Log, Database Explorer, Gradle을 늘 보이고 Services, Notifications 단추가 없다.

## 설치본 결과

CI 실행 48572232650(커밋 6a676c57)의 설치 파일을 격리 폴더에 설치했다. 제품 0.172.0, 확장 0.305.31, Code OSS 1.143.1. 숨은 데스크톱에서 Java 표본(menu-observe-java)과 Database 표본(menu-observe-db-import)을 따로 열고 CDP 마우스·키 입력으로 눌렀다.

### 메뉴 비교

| 비교 | 0.171.0 | 0.172.0 |
| --- | --- | --- |
| 메인 메뉴, IntelliJ IDEA 편집기 기록: 순서가 같은 메뉴 | 51/59 | 51/59 |
| 메인 메뉴 단축키 | 196/197 | 196/196 |
| 오른쪽 클릭 메뉴 IntelliJ IDEA: 순서·키 | 35/35, 109/109 | 35/35, 109/109 |
| 오른쪽 클릭 메뉴 DataGrip: 순서·키 | 36/39, 95/95 | 36/39, 95/95 |
| 거터·탭 줄·도구 창 단추(Java) | 19/19 메뉴, 123/123 행 | 19/19 메뉴, 123/123 행 |
| 거터·탭 줄·도구 창 단추(Database) | 13/13 메뉴, 69/69 행 | 13/13 메뉴, 69/69 행 |
| 도구 창 메뉴 Java(Project, Structure, Problems, Terminal, Version Control, Maven) | Structure·Maven 머리글이 막대에 가렸다 | 44/46 메뉴, 275/297 행. Structure·Maven은 아직 막대 메뉴가 열린다(아래 결함) |
| 도구 창 메뉴 Database(Database Explorer, Files) | Files 머리글 빈 곳이 Code OSS 메뉴 | 14/14 메뉴, 84/84 행, 단축키 17/20 |

메인 메뉴의 남은 8개는 글자 차이다. 제품 이름(What's New in Rocketbrain 등), 파일 이름이 들어가는 행(Build Module 'menu-observe', Recompile 'App.java', Run 'observe.sql'), 창 제목, 최근 프로젝트 목록, 저장한 배치가 있을 때만 보이는 Layouts > Custom, 0.173.0에서 바꾸는 Status Bar Widgets다. DataGrip 오른쪽 클릭 메뉴 3개도 Run 'observe.sql' 대신 Run Current File로 쓰는 차이만 남았다. 도구 창 메뉴의 단축키 차이는 모두 Speed Search다. 원본 화면은 "Ctrl+F or any symbol"로 쓰는데 기록 도구는 Ctrl+F만 읽었다.

### 누른 키

| 키 | 결과 |
| --- | --- |
| Ctrl+NumPad * 1, 2 (Markdown 첫 줄) | 18줄이 보이던 파일이 6줄(접힌 곳 2), 12줄(접힌 곳 3)로 바뀌었다 |
| Ctrl+Shift+NumPad * 1, 2 | 같은 파일이 6줄(접힌 곳 2), 12줄(접힌 곳 3) |
| Ctrl+Alt+E (줄을 고른 뒤 찾기 막대) | Find in Selection이 꺼짐 → 켜짐 → 꺼짐. 단추 툴팁도 Find in Selection (Ctrl+Alt+E)로 쓴다. Alt+L은 아무것도 하지 않는다 |
| Ctrl+J | Select a snippet 목록이 열렸다 |
| Ctrl+Shift+F4 (터미널) | 터미널 2개가 1개가 됐다 |
| Window > Layouts > Default | 단축키 없이 보인다 |

누르지 못한 키: Alt+Shift+\와 Alt+]·[(인라인 제안 제공자가 없다), Ctrl+Shift+`(표본 폴더에 열린 Git 저장소가 없다), Ctrl+Shift+P(새 프로필이라 Java 엔진이 없다), Alt+Shift+R(실행한 테스트가 없다), Ctrl+Alt+]·[(창이 하나다), 결과 표 Ctrl+Alt+Shift+M(표본 데이터 소스에 닿는 서버가 없다).

### 결함

오른쪽 도구 창 막대 옆의 도구 창은 내용만 막대 앞까지 줄었다. Structure를 열면 내용 폭은 247px로 줄었지만, 머리글은 도구 창 끝까지 뻗어 Options 단추(x=1372)가 막대 밑에 있었다. 그 자리를 오른쪽 클릭하면 도구 창 메뉴 대신 막대 메뉴(Hide, Move to, Show Tool Window Names)가 열렸다. Code OSS가 도구 창 요소의 폭은 그대로 두고 안쪽만 다시 그리기 때문이다.

설치본에 도구 창 오른쪽 여백 42px을 CSS로 넣어 보면 Options가 x=1330으로 옮겨 가고 원본 메뉴가 열린다. 이 상태에서 Java 도구 창 메뉴는 54/54 메뉴, 349/349 행, 단축키 78/86(차이 8개는 모두 Speed Search 표기)이었다. Structure 머리글 메뉴의 Collapse All은 펼친 노드 3개를 접힌 노드 1개로, Expand All은 다시 펼친 노드 3개로 만들었다. Java 엔진이 없는 새 프로필이라 Markdown 파일의 구조로 눌렀고, 이 인스턴스에서 Markdown 기능이 켜지지 않아 QA 드라이버로 켰다. Database 인스턴스에서는 Markdown 파일을 열자 바로 켜졌다. 이 여백은 0.173.0에 넣는다.

기록: research/captures/rocketbrain-main-menu-0172, rocketbrain-context-menus-0172, rocketbrain-context-menus-unit2-0172, rocketbrain-context-menus-unit3-0172(java.json은 그대로, java-padded.json은 여백을 넣은 상태).
