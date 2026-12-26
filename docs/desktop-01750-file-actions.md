# Desktop 0.175.0 Reformat File, File Path, Copy

0.175.0은 원본 단축키 가운데 창이 없어 누를 수 없던 Ctrl+Alt+Shift+L, Ctrl+Alt+F12, DataGrip의 F5와 Ctrl+Shift+S를 원본 창과 같은 구성으로 연다.

## 원본 기록

2026-12-11에 격리 프로필의 IntelliJ IDEA 2026.3과 DataGrip 2026.3을 숨은 데스크톱에 띄우고, 프로세스 안 관찰 도구로 키를 눌러 열린 창의 구성과 화면을 읽었다(research/captures/original-dialogs-20261211, 공개하지 않음).

| 키 | IntelliJ IDEA (App.java) | DataGrip (observe.sql) |
| --- | --- | --- |
| Ctrl+Alt+Shift+L | Reformat File: App.java 창. Scope(Only changes uncommitted to VCS, Selected text, Whole file), Options(Optimize imports, Rearrange code, Code cleanup, Do not keep line breaks), 도움말, Run, Cancel | Reformat File: observe.sql 창. Options는 Code cleanup, Do not keep line breaks |
| Ctrl+Alt+F12 | Show in Explorer 목록 팝업. 파일, 그 위 폴더들, 드라이브(D:) 순서 | 같다 |
| F5 | App.java는 Copy Class 창, pom.xml은 Copy 창 | Copy 창 |
| Ctrl+Shift+S | 아무 창도 열리지 않음 | Copy 창(Save As…) |

Scope는 선택한 글자가 없으면 Whole file이, 있으면 Selected text가 골라져 있다. 이 표본에는 Git 저장소가 없어 Only changes uncommitted to VCS가 비활성이다. Copy 창은 "Copy file <경로>" 한 줄, New name(확장자 앞까지 선택됨), To directory(목록과 찾아보기 단추), Open in editor, 도움말, OK, Cancel 순서다.

## 바뀐 점

| 키·메뉴 | 0.174.0 | 0.175.0 |
| --- | --- | --- |
| Ctrl+Alt+Shift+L, Code > Reformat File… | 반응 없음, 메뉴 행 비활성 | Reformat File 창. Run을 누르면 고른 범위(수정한 줄, 선택, 파일 전체)를 정렬하고, IntelliJ IDEA 모드에서 Optimize imports를 켜면 먼저 import를 정리한다. Optimize imports와 Only changes uncommitted 선택은 다음에 열 때 남는다 |
| Ctrl+Alt+F12, File Path 메뉴 행 | 반응 없음 | 캐럿 아래에 Show in Explorer 팝업. 파일 행은 파일 탐색기에서 그 파일을 고른 채로, 폴더 행은 그 폴더를 연다 |
| DataGrip F5, Ctrl+Shift+S, File > Save As…, Refactor > Copy File… | 키 반응 없음, Save As… 비활성 | 편집기의 파일 또는 Files에서 고른 항목의 Copy 창 |
| DataGrip Copy 창 | 설명 없이 New name부터, 단추는 Cancel, Copy 순서 | 원본처럼 Copy file <경로> 줄, 확장자 앞까지 선택된 New name, OK, Cancel 순서 |

## 0.174.0 설치본에서 찾은 결함 수정

pom.xml이 프로젝트 폴더 맨 위에 있어도 Maven 단추가 보이지 않던 문제를 고쳤다. 이제 폴더 맨 위의 pom.xml, build.gradle(.kts), settings.gradle(.kts)는 파일 검색 없이 바로 확인하고, 하위 폴더 검색이 창을 막 연 때 빈 결과를 내면 15초 뒤 한 번 더 찾는다.

## 남은 차이

- Reformat File의 Rearrange code, Code cleanup, Do not keep line breaks는 Rocketbrain에 그 기능이 없어 비활성이다(0.502.0부터 SQL 파일에서는 Do not keep line breaks를 쓸 수 있다). 도움말 단추도 비활성이다.
- Only changes uncommitted to VCS는 프로젝트에 Git 저장소가 열려 있으면 켜진다. 원본은 파일이 버전 관리 아래에 있는지로 정한다.
- IntelliJ IDEA 모드의 F5(Copy Class 창, 파일 Copy 창)는 아직 없다.
- Copy 창의 To directory는 원본처럼 직접 입력하고 Ctrl+Space로 경로를 채우는 칸이 아니라 목록과 찾아보기 단추다.

## 설치본 결과

2026-12-11에 CI 빌드(실행 48600794676, 커밋 3f8306e5)로 만든 0.175.0 설치 파일을 격리 폴더에 설치하고(제품 0.175.0, 확장 0.305.34), 숨은 창에서 CDP 키·마우스 입력으로 확인했다.

| 확인 | 결과 |
| --- | --- |
| Java 프로젝트(pom.xml이 맨 위) 도구 창 막대 | 오른쪽에 Notifications, Database Explorer 아래 Maven이 보였다. 0.174.0의 결함이 고쳐졌다 |
| Code > Reformat File… (App.java) | Reformat File: App.java 창. Only changes uncommitted to VCS, Selected text 비활성, Whole file 선택, Optimize imports만 켤 수 있고 나머지 Options 비활성, ?, Run, Cancel |
| 세 줄을 고른 뒤 같은 메뉴 | Selected text가 골라진 채 열렸다. Escape로 닫혔다 |
| Ctrl+Alt+Shift+L (observe.sql, DataGrip 모드) | Reformat File: observe.sql 창. Options는 Code cleanup, Do not keep line breaks. 첫 줄 공백을 늘린 뒤 Enter(Run)를 누르자 SQL 서식이 적용됐다 |
| Ctrl+Alt+F12 (App.java) | 캐럿 아래 Show in Explorer 팝업. App.java, demo, java, main, src, menu-observe-java … Workspace, 드라이브 순서. 위아래·Home·End로 선택이 움직였고 Escape로 닫혀 편집기로 포커스가 돌아갔다. 파일 탐색기를 열지 않으려고 행은 누르지 않았다 |
| F5, Ctrl+Shift+S (observe.sql) | Copy 창. Copy file <경로>, New name은 observe까지 선택, OK가 Cancel 앞. Escape로 닫혀 편집기로 돌아갔다 |
| Files에서 observe.sql에 둔 뒤 F5 | 같은 Copy 창. Escape로 닫혀 Files로 돌아갔다 |
| File > Save As… (DataGrip 모드) | 창이 열리지 않았다. 메뉴 막대가 누른 행의 클릭 이벤트를 명령 인자로 넘기고, Copy 명령이 그것을 고른 항목으로 읽었다. 0.176.0에서 고친다 |

설치본에서 본 다른 차이: Java 엔진이 없는 새 프로필에서는 Java 파일에 서식 제공자가 없어 Ctrl+Alt+Shift+L이 반응하지 않는다(메뉴 행은 창을 연다). Show in Explorer의 드라이브 행과 Copy 창 경로의 드라이브 글자가 소문자(d:)로 보이고, Reformat File 창을 Escape로 닫으면 포커스가 편집기로 돌아가지 않는다. 0.176.0에서 함께 고친다.
