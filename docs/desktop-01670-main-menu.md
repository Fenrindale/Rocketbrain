# Desktop 0.167.0 메인 메뉴

0.167.0은 메인 메뉴를 원본의 구조로 바꾼 버전이다. 기준은 [메인 메뉴 기록](original-main-menu-20261210.md)과 [편집기 상태별 기록](original-editor-menus-20261210.md)이다. 2026.3의 IntelliJ IDEA와 DataGrip에서 편집기를 연 상태와 닫은 상태를 모두 기록했다.

## 바뀐 점

- Java 모드는 IntelliJ IDEA의 12개 메뉴를 쓴다. 순서는 File, Edit, View, Navigate, Code, Refactor, Build, Run, Tools, VCS, Window, Help다.
- Database 모드는 DataGrip의 8개 메뉴를 쓴다. 순서는 File, Edit, View, Navigate, Run, VCS, Window, Help다. Code, Refactor, Build, Tools 메뉴는 없앴다. 그 메뉴에 있던 SQL 동작은 DataGrip과 같은 자리로 옮겼다. Reformat Code는 Edit로, Subquery as CTE는 Edit > Refactor로 갔다.
- 각 메뉴의 행, 구분선, 하위 메뉴 순서는 기록과 같다. IntelliJ IDEA는 575행, DataGrip은 344행이다.
- 편집기가 열려 있을 때만 보이는 행이 있고, 닫혀 있을 때만 보이는 행도 있다. 원본과 같은 조건으로 나타난다.
- Code OSS에만 있던 메뉴와 행은 없앴다. Selection, Terminal 메뉴와 New Window, Open Workspace from File 같은 행이 해당한다.
- 원본에 없는 Import Project… 행도 없앴다. 같은 기능은 File > New > Project from Existing Sources…에 있다.

## 행과 동작

각 행은 다음 순서로 동작을 찾는다.

1. 같은 메뉴에 제목이 같은 Rocketbrain 동작이 있으면 그 동작을 쓴다.
2. 없으면 원본 단축키가 Rocketbrain에서 실행하는 명령을 쓴다. 단축키가 없는 행은 하나씩 맞춘 표를 쓴다. 예를 들어 Window > Editor Tabs > Close Other Tabs는 Code OSS의 다른 편집기 닫기를 쓴다.
3. Database 모드에서는 DataGrip에 없는 메뉴에 있던 동작을 찾아 같은 제목의 행에 붙인다.
4. 그래도 없으면 행을 비활성으로 보여 준다. 메뉴 구조는 원본과 같게 두고, 아직 없는 기능은 눌리지 않게 한다.

Recent Projects, Layouts, Status Bar Widgets는 사용자의 프로젝트와 화면에 따라 행이 바뀐다. 이 세 하위 메뉴는 Rocketbrain의 목록을 그대로 쓴다.

Enter Full Screen처럼 상태에 따라 Enter와 Exit가 바뀌는 행은 Rocketbrain의 표시를 따른다. 원본도 상태에 따라 바뀐다.

Home 화면의 File과 View는 Home을 관찰한 기록을 그대로 쓴다. 프로젝트 창의 같은 하위 메뉴와는 따로 움직인다.

설정의 Menus and Toolbars > Main Menu도 바뀐 메뉴를 보여 준다. Database 모드에서는 Code, Refactor, Build, Tools가 목록에서 빠진다. Add… 목록에는 동작이 연결된 행만 나온다.

## 남은 차이

- DataGrip File > New > Data Source의 일부 데이터베이스는 원본에서 하위 메뉴가 있다. 그 하위 메뉴는 기록하지 않았다. Rocketbrain은 그 행을 누르면 바로 데이터 소스 창을 연다.
- 비활성 행은 해당 기능을 만들 때 하나씩 연결한다.

## 설치본 결과

2026-12-10에 CI 빌드(run 48502754068, 커밋 a9dc3191)의 설치 파일을 격리 폴더에 설치해서 확인했다. 설치 파일 SHA-256은 `68028121568819cc22e9d8009384930f23dabc47422d3e9621ff8d0ce37860be`이다. 사용자 화면과 분리된 데스크톱에서 띄우고 CDP 마우스 입력으로 햄버거 단추, 메뉴 머리글, 하위 메뉴를 차례로 열었다. 일반 행은 아래 누름 확인에서만 눌렀다.

원본 기록과 같은 방법으로 비교했다. 메뉴마다 행 글자와 구분선이 같은 순서인지 보고, 행이 원본과 같은 자리에 있는지 셌다. 하위 메뉴는 3단계까지 열었다.

| 상태 | 순서가 같은 메뉴 | 같은 자리의 행 | 단축키가 같은 행 | Rocketbrain 행 | 비활성 행 |
| --- | --- | --- | --- | --- | --- |
| Java 모드, 편집기 열림 | 47 / 59 | 507 / 558 | 100 / 197 | 549 | 273 |
| Java 모드, 편집기 없음 | 39 / 52 | 356 / 453 | 63 / 130 | 436 | 206 |
| Database 모드, 편집기 열림 | 24 / 34 | 287 / 337 | 41 / 90 | 319 | 134 |
| Database 모드, 편집기 없음 | 23 / 32 | 253 / 309 | 32 / 79 | 291 | 118 |

0.165.0에서는 Java 모드 편집기 열림 상태에서 순서가 같은 메뉴가 2개, 같은 자리의 행이 20개였다. Database 모드는 1개와 11개였다.

순서가 다른 메뉴의 차이는 다음과 같다.

- 원본에 있던 관찰용 프로젝트와 파일 이름, 제품 이름이 들어간 행은 일반 이름이나 Rocketbrain으로 바뀌었다. Build Module, Run Current File, What's New in Rocketbrain 같은 행이다. 의도한 차이다.
- Recent Projects, Layouts, Status Bar Widgets, Window의 열린 프로젝트 목록은 Rocketbrain의 실제 목록이다. Recent Projects에는 Code OSS의 Reopen Closed Editor, More, Clear Recently Opened가 남아 있고 Manage Projects…가 없다.
- File > Open…이 보이지 않는다. 같은 이름의 Code OSS 행이 macOS에서만 보이는 행이라서 Windows에서 숨는다.
- View > Appearance > Compact Mode가 Enter Compact Mode로 보인다.
- Window > Editor Tabs > Maximize Editor/Normalize Splits가 Unmaximize Group으로 보인다.
- 편집기가 열려 있으면 Window > Active Tool Window > Resize가 보이지 않는다. 원본의 편집기 상태 기록에서 Resize 안을 열지 않았는데, 생성 과정이 이를 편집기 없는 상태에만 있는 행으로 잘못 봤다.

단축키 표시가 다른 행은 대부분 Rocketbrain이 이 행에 단축키를 표시하지 않는 경우다. 비활성 행은 아직 동작을 연결하지 않은 행이다.

설치본에서 행을 직접 눌러 본 결과는 다음과 같다.

| 모드 | 행 | 결과 |
| --- | --- | --- |
| Java | Window > Editor Tabs > Split Right | 편집기 그룹이 둘로 나뉨 |
| Java | Window > Editor Tabs > Unsplit All | 다시 하나로 합쳐짐 |
| Java | Edit > Find > Find… | 찾기 막대가 열림 |
| Java | Code > Generate… | Generate 동작이 실행됨. 커서가 클래스 밖이라 안내 메시지가 뜸 |
| Java | Code > Delegate Methods… | 비활성. 눌러도 아무 일이 없음 |
| Java | File > Settings… | Settings 창이 열림 |
| Java | Help > About | About 창이 열림 |
| Database | File > Data Sources… | Data Sources and Drivers 창이 열림 |
| Database | File > New > Data Source > MySQL | 같은 창에 새 데이터 소스가 추가된 채로 열림 |
| Database | Edit > Reformat Code | 정렬 안 된 SQL이 줄과 공백에 맞게 정리됨 |
| Database | Window > Editor Tabs > Split Right, Unsplit All | 나뉘었다가 다시 합쳐짐 |
| Database | Help > Keyboard Shortcuts PDF | 비활성 |

`Alt+\`는 편집기에서 메인 메뉴의 File을 열었다. Escape를 누르면 메뉴가 닫히고 초점이 편집기로 돌아왔다.

위 차이 가운데 File > Open…, Compact Mode, Maximize Editor/Normalize Splits, Resize, Recent Projects는 다음 버전에서 고친다.
