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

설치본에서 확인한 뒤 적는다.
