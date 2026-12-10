# 편집기 상태별 메인 메뉴 기록

2026-12-10에 원본 두 제품과 Rocketbrain 0.165.0 r5의 메인 메뉴를 같은 방식으로 기록했다. 각각 편집기가 없는 상태와 편집기에 포커스가 있는 상태 두 가지다. 전수 관찰의 세 번째 단위다. 앞 단위는 [메인 메뉴](original-main-menu-20261210.md)와 [키맵](original-keymap-20261210.md)이다.

## 관찰 조건

원본은 앞 단위와 같은 격리 프로필, 사용자 화면과 분리된 데스크톱, 관찰용 에이전트로 기록했다. 프로젝트는 이번 기록을 위해 새로 만들었다.

- IntelliJ IDEA 2026.3: App.java 하나만 든 Maven 프로젝트를 열고 App.java 편집기에 포커스를 뒀다. JDK는 설정하지 않았다.
- DataGrip 2026.3: 새 프로젝트에 MySQL 데이터 소스 하나를 만들고(연결은 하지 않음) observe.sql을 그 데이터 소스에 연결했다. 그다음 observe.sql 편집기에 포커스를 뒀다.
- 편집기 없는 상태는 같은 프로젝트에서 편집기를 모두 닫은 상태다. 2026.3에서는 빈 편집기 자리에 에이전트 입력란이 나오고, 포커스도 그리로 간다.

Rocketbrain은 r5 설치본을 같은 분리 데스크톱에서 띄우고 CDP 마우스 입력으로 기록했다.

- Java 모드: 같은 Java 프로젝트의 App.java를 열었다.
- Database 모드: 표본 프로젝트의 sample.sql을 열었다.

순회 방법은 앞 단위와 같다. 햄버거를 누르고, 머리글에 포인터를 올려 메뉴를 바꾸고, 하위 메뉴 항목만 누른다. 이번에 순회 스크립트를 이렇게 고쳤다.

- 하위 메뉴를 열기 전에 일반 항목에 포인터를 올려 이미 열린 옆 하위 메뉴를 닫는다.
- 누르기 직전에 항목을 글자로 다시 찾는다.
- 새로 생긴 창이 누른 항목 옆에 있을 때만 그 항목의 하위 메뉴로 인정한다.
- Rocketbrain의 File 메뉴는 창보다 길어서 스크롤된다. 그래서 화면에 보이는 항목만 누른다.

하위 메뉴는 3단계까지 기록했다. DataGrip의 New > Data Source 아래 드라이버별 4단계 메뉴 13개는 열지 않았다.

## 원본: 편집기 유무에 따른 차이

| 항목 | IDEA 편집기 없음 | IDEA App.java | DataGrip 편집기 없음 | DataGrip observe.sql |
| --- | --- | --- | --- | --- |
| 메뉴 행 | 12개 | 12개 | 8개 | 8개 |
| 전체 항목 (하위 메뉴 포함) | 457개 | 564개 | 313개 | 341개 |
| 이 중 비활성 | 193개 | 119개 | 90개 | 54개 |
| 열린 하위 메뉴 | 41개 | 49개 | 25개 | 27개 |

메뉴 행은 편집기 유무와 상관없이 같다.

- DataGrip은 편집기가 있어도 8개다. Code, Refactor, Tools 메뉴는 없다.
- DataGrip에서는 Generate와 Refactor가 Edit 메뉴 안의 하위 메뉴로 들어 있다.

편집기에 포커스가 생기면 항목이 늘고, 비활성이던 항목이 활성으로 바뀐다.

- IDEA: 새 항목이 119개 나오고 79개가 활성으로 바뀐다.
  - Refactor 메뉴의 첫 단계 항목은 5개에서 21개로 는다.
  - View에는 Quick Documentation, Parameter Info, Active Editor 등이 생긴다.
- DataGrip: 새 항목이 34개 나오고 36개가 활성으로 바뀐다.
  - Run에 Execute, Execute to File, Explain Plan, Run 'observe.sql', Full-Text Search가 생긴다.
  - Navigate에 Jump to Query Console, Browse Query History, File Path가 생긴다.
  - Edit > Refactor에 Subquery as CTE와 Extract/Introduce가 생긴다.
- IDEA Run 메뉴 첫 줄의 안내 문구도 바뀐다. 편집기가 없으면 "Cannot run the current file: the editor is not in focus"이고, App.java 편집기에서는 "The file in the editor is not runnable"이다. 이 프로젝트에는 JDK를 설정하지 않았다.

## Rocketbrain 0.165.0과 비교

메뉴 경로와 항목 이름으로만 비교했다. 끝의 "…"와 "..."는 같은 것으로 봤다. 이름이 같다고 동작이 같다는 뜻은 아니다.

| 항목 | Java 모드 / IDEA (편집기) | Database 모드 / DataGrip (편집기) |
| --- | --- | --- |
| 메뉴 행 | 12개 / 12개 | 11개 / 8개 |
| 원본 첫 단계 항목 | 223개 | 122개 |
| Rocketbrain에 같은 이름으로 있는 항목 | 50개 (22%) | 25개 (20%) |
| 같은 메뉴 안에서 원본에 없는 Rocketbrain 항목 | 72개 | 62개 |
| 원본에 없는 메뉴 | 없음 | Code, Refactor, Tools |

Rocketbrain 메뉴는 편집기 유무에 따라 거의 바뀌지 않는다. 전체 항목이 Java 모드 301개와 295개, Database 모드 245개와 239개로 몇 개만 다르다.

메뉴별로 크게 다른 곳은 다음과 같다.

- Navigate, Run 메뉴가 Code OSS 메뉴 그대로다.
  - Go to Definition, Go to References, Start Debugging, Run Without Debugging, Add Configuration 같은 항목이 있다.
  - 원본의 Declaration or Usages, Implementation(s), File Structure, Type Hierarchy가 없다.
- Database 모드 Run 메뉴에는 Execute, Execute to File, Explain Plan이 없다. 대신 디버거 항목이 있다.
- Database 모드 Navigate 메뉴에는 Database Object, Jump to Query Console, Browse Query History가 없다.
- Edit 메뉴는 원본이 28개, Rocketbrain이 10개다.
  - 원본의 Find Usages, Column Selection Mode, Duplicate Line, Join Lines, Toggle Case가 없다.
  - Toggle Line Comment, Emmet: Expand Abbreviation 같은 Code OSS 항목이 있다.
- File 메뉴에는 New Window, Open Workspace from File, Add Folder to Workspace, Save Workspace As, Auto Save, Revert File, Close Window 같은 Code OSS 항목이 남아 있다.
- Help 메뉴는 원본 22~23개 가운데 Rocketbrain에 같은 이름으로 있는 항목이 거의 없다. Editor Playground, Get Started with Accessibility Features 같은 Code OSS 항목이 있다.
- 원본 메뉴에 단축키가 표시되는데 Rocketbrain에는 표시되지 않는 항목이 있다. 예를 들어 Save All은 원본에서 Ctrl+S가 붙어 있고, Rocketbrain에서는 단축키 없이 비활성으로 나온다.

## 프로젝트 신뢰 창

새 프로젝트를 열 때 두 원본 모두 "Trust and Open Project" 창을 먼저 띄웠다.

- 단추: Trust Project, Preview in Safe Mode, Don't Open, 도움말
- 체크박스 1: "Trust all projects in 'projects' folder"
- 체크박스 2: IDE와 프로젝트 폴더를 Microsoft Defender 제외 목록에 넣는 항목. 기본으로 켜져 있다.

두 번째 항목이 켜진 채 Trust Project를 누르면 IDE가 관리자 권한으로 PowerShell을 실행하려 한다. 이번 기록에서는 60초 뒤 실패로 끝났고 제외 목록은 바뀌지 않았다. 다음 관찰부터는 이 항목을 끄고 누른다.
