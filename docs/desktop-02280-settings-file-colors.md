# Desktop 0.228.0 Settings > File Colors 페이지

0.228.0에서는 Database 모드 Settings > Appearance & Behavior > File Colors 페이지를 IntelliJ IDEA와 DataGrip 원본 배치로 바꿨다. 같은 색이 여러 범위에 걸릴 때 목록의 첫 범위 색을 쓰도록 바꿨다.

## 원본 기록

IntelliJ IDEA 2026.3과 DataGrip 2026.3의 Settings에서 File Colors를 열어 화면과 구성요소를 기록했다(`orig-idea/settings-file-colors-0227.png`, `orig-dg/settings-file-colors-0227.png`와 각 `.json`). 두 원본의 배치는 같다.

- 맨 위 한 줄에 Enable file colors, Use in editor tabs, Use in project view 체크 상자(모두 켬).
- 그 아래 테두리가 있는 표. 표 위쪽 단추 줄에 Add(+, 범위 목록이 열림), Remove, Up, Down이 있고, 고른 줄이 없으면 Remove, Up, Down은 비활성이다.
- 표 머리글은 Scope, Color, Share through VCS(물음표 표시)다. IntelliJ IDEA는 Non-Project Files(Yellow)와 Tests(Green), DataGrip은 Non-Project Files(Yellow) 줄이 있다.
- 표 아래 "Files can belong to several scopes. If there are two colors for one scope, the color of the first scope in the list is used." 안내와 Manage scopes… 링크.

## 0.227.0까지

체크 상자가 세 줄로 따로 있었고 Use in project view는 꺼진 채 설명이 붙어 있었다. Manage Scopes… 단추, Configure colors와 Local 제목, Scope/Color/Order/Share through VCS 열, 줄마다 Up, Down, Remove 단추, 표 아래 범위 고르기 목록과 Add 단추, Rocketbrain 안내문 두 개가 있었다. 여러 범위가 맞으면 목록의 마지막 범위 색을 썼다.

## 바꾼 것

- 체크 상자 세 개가 한 줄이다. Use in project view는 Rocketbrain이 Files 트리에 색을 칠하지 않아 원본처럼 켜진 채 비활성이다.
- 표 위 단추 줄에 Add, Remove, Up, Down이 있다. Add를 누르면 아직 색이 없는 범위 목록이 열리고, 고르면 그 줄이 추가되어 선택된다. Esc로 목록을 닫는다. 범위 칸을 눌러 줄을 고르면 Remove, Up, Down이 그 줄에 동작한다.
- 표 머리글은 Scope, Color, Share through VCS다. Share through VCS 체크 상자는 비활성이다.
- 표 아래에 원본 안내문과 Manage scopes… 링크가 있다. 링크를 누르면 Scopes 페이지로 간다. Rocketbrain 안내문은 없앴다.
- 편집기 탭 색은 목록 위에서부터 처음 맞는 범위의 색이다.

## 시험

- 새 파일 `test/desktop-file-colors-settings.test.js`: 기존 File Colors 시험 다섯 개를 `test/desktop-workbench.test.js`에서 옮겨 새 배치(Add 목록, 줄 고르기, 링크)에 맞췄다. 첫 범위 색을 쓰는지, 고른 줄을 Up으로 올리면 색이 바뀌는지, 앞의 범위를 지우면 다음 범위 색으로 돌아가는지 본다.
- 같은 파일에 배치 시험을 더했다: 한 줄의 체크 상자 세 개, 안내문 없음, 단추 줄 이름과 비활성 상태, 표 머리글, 안내문, 링크, Add 목록과 Esc, 줄 고르기에 따른 단추 상태, Remove.

## 남은 차이

- Color 칸은 원본의 이름 붙은 색 목록(Yellow, Green 등) 대신 색 고르기 칸이다.
- 기본 줄(Non-Project Files, Tests)이 없다. Rocketbrain에는 Non-Project Files 범위가 없다.
- Share through VCS 옆 물음표의 설명 글은 원본에서 기록하지 않아 넣지 않았다.
- Java 모드에는 File Colors 페이지가 없다.
