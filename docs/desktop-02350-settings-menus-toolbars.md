# Desktop 0.235.0 Settings > Menus and Toolbars 동작 트리

0.235.0에서는 Appearance & Behavior > Menus and Toolbars를 원본 IntelliJ IDEA와 DataGrip처럼 한 트리로 바꿨다. 트리 위에는 원본 순서의 도구 단추와 거르기 칸이 있다. Rocketbrain에만 있던 Quick Actions Popup Toolbar 설정 페이지는 없앴고 그 내용은 트리의 같은 이름 묶음으로 옮겼다. Query Execution 등에서 이름 끝 쌍점이 두 번 보이던 문제도 고쳤다.

## 원본 기록

- DataGrip: `orig-dg/settings-menus-toolbars-0233.png`, `orig-dg/settings-menus-add-0233.png`, 묶음 목록 `orig-dg/settings-menus-toolbars-groups-0233.txt`, Main Menu 자식 `orig-dg/settings-menus-main-menu-0233.txt`, Main Toolbar 자식 `orig-dg/settings-menus-main-toolbar-0233.txt`.
- IntelliJ IDEA: `orig-idea/settings-menus-toolbars-0233.png`, 묶음 목록 `orig-idea/settings-menus-toolbars-groups-0233.txt`, Main Menu와 Main Toolbar 자식 `orig-idea/settings-menus-main-toolbar-0233.txt`.
- 페이지 위쪽 왼쪽에 Add…, Edit Icon(연필), Move Up, Move Down, 구분선, Remove, Restore Actions 단추가 있고 오른쪽에 거르기 칸이 있다. 그 아래가 한 트리다.
- 페이지를 열면 Main Menu가 골라져 있다. 맨 위 묶음은 IDEA 21개, DataGrip 21개이고 목록이 조금 다르다(IDEA에는 Floating Code Toolbar Web, VCS Local Changes Toolbar, DataGrip에는 Explain Plan, SQL Floating Toolbar).
- Main Menu 아래는 메뉴 막대의 메뉴다(IDEA: File, Edit, View, Navigate, Code, Refactor, Build, Run, Tools, Git, Window, Help). Main Toolbar 아래는 Left, Center, Right이고 각각 위젯과 동작이 들어 있다.
- Quick Actions Popup Toolbar 아래는 Load Full Cell, Related Rows, Open URL, Open File URI다. 설정 트리에는 Quick Actions Popup Toolbar라는 페이지가 없다.
- Add… 단추가 여는 창과 Restore Actions 메뉴는 원본 설정 창에 Space와 Enter를 보내지 않는 규칙 때문에 아직 기록하지 않았다.

## 0.234.0까지

Menus and Toolbars는 Main Menu, Main Toolbar 단추로 편집할 대상을 고르고, Java Main Toolbar, Database Main Toolbar, Common Main Toolbar 단추나 "View › Appearance" 같은 평평한 메뉴 이름 목록에서 다시 고른 뒤 그 아래 목록을 편집했다. 도구 단추는 목록 아래에 있었고 원본에 없는 안내 글이 있었다. Quick Actions Popup Toolbar는 Menus and Toolbars 아래 따로 된 설정 페이지였다.

## 바꾼 것

- 페이지가 한 트리다. 맨 위 묶음은 모드에 따라 원본 IDEA 또는 DataGrip의 목록과 순서를 따른다. 처음에는 Main Menu가 골라져 있다.
- Main Menu 아래에 메뉴 막대의 메뉴가 있고, 메뉴를 펴면 동작과 하위 메뉴가 원래 순서로 나온다. 하위 메뉴도 펼 수 있다. 프로젝트가 없는 창에서는 File과 View가 Home 화면의 메뉴다.
- Main Toolbar 아래는 Left, Center, Right다. Left와 Center에는 원본에 기록된 위젯이 비활성으로 있다. Right에는 현재 모드의 머리줄 동작과 공통 동작이 있고 편집된다.
- Quick Actions Popup Toolbar 아래에 Load Full Cell(비활성), Related Rows, Open URL, Open File URI가 있다. Remove는 그 설정을 끄고 Add…는 다시 켠다. Apply 전에는 바뀌지 않는다. 데이터 그리드의 사용자 지정 링크는 이 묶음을 골라 Settings를 연다.
- 다른 묶음은 원본 자리에 비활성으로 있다.
- 도구 단추가 트리 위에 원본 순서(Add…, Edit Icon…, Move Up, Move Down, Remove, Restore Actions…)로 있고 오른쪽에 거르기 칸이 있다. 거르기는 맞는 줄과 그 위 묶음을 펼쳐 보인다.
- 트리는 위아래 화살표, Home, End로 움직이고 오른쪽 화살표로 펴고 왼쪽 화살표로 접거나 위 묶음으로 간다. 두 번 누르거나 펼침 표시를 누르면 펴고 접는다.
- 머리줄 오른쪽 클릭의 Customize Toolbar…는 Main Toolbar를 고르고 Right를 편 상태로 연다.
- Add…, Edit Icon…, Restore Actions…가 여는 작은 창은 0.234.0의 것을 그대로 쓴다. Restore Selected Menu는 고른 줄이 들어 있는 메뉴를 되돌린다.
- 이름이 쌍점으로 끝나는 설정 줄(When caret inside statement execute:, Show results in:, Parameter patterns: 등)에 쌍점을 하나 더 붙이지 않는다.
- Query Execution의 Execute 설정은 이름을 한 열에 두고 선택 상자를 213px 너비로 다음 열에 맞춘다.
- 트리 코드는 `desktop/workbench/rocketbrainMenusToolbars.ts` 새 모듈에 있다.

## 시험

- `test/desktop-workbench.test.js`: 두 모드의 맨 위 묶음 목록과 순서, 처음 고른 줄, 도구 단추 순서, 비활성 묶음, Main Toolbar의 Left·Center·Right와 Center 위젯, 키보드 이동, 거르기를 본다. 기존 Main Menu·Main Toolbar 편집 시험은 트리 경로로 줄을 골라 같은 결과(머리줄, 실제 메뉴, 저장, 되돌리기, 저장 실패)를 확인한다. Quick Actions 묶음은 Remove와 Cancel, Apply, Add…로 설정이 쓰이는지 본다. 쌍점으로 끝나는 줄에 두 번째 쌍점이 붙지 않는다.
- `test/desktop-settings-catalog.test.js`: DataGrip 설정 트리에 Quick Actions Popup Toolbar 페이지가 없다.
- `test/data-editor-quick-actions.test.js`: 사용자 지정 링크가 Menus and Toolbars의 Quick Actions Popup Toolbar 묶음을 연다.

## 남은 차이

- Add… 창과 Restore Actions 메뉴는 원본을 기록하지 않아 Rocketbrain의 작은 창이다. 원본은 별도 Add Action 대화상자다.
- Edit Icon…, Move Up, Move Down, Remove, Restore Actions는 원본처럼 그림 단추지만 아이콘 모양은 Code OSS 아이콘이다.
- Main Toolbar의 Right는 Rocketbrain 머리줄의 동작을 낱개로 보인다. 원본은 Run Widget 같은 위젯 묶음과 ExecutionTargetsToolbarGroup 등을 보인다.
- Main Menu 아래 메뉴 이름은 Rocketbrain 메뉴 막대를 따른다. DataGrip 원본의 DatabaseView.DGVcsGroup처럼 내부 이름이 보이는 줄은 따라 하지 않았다.
- Editor Popup Menu 등 나머지 묶음은 편집할 수 없다.

## 설치본 결과

GitHub Actions 빌드 48959228553(커밋 54504c0c)의 설치본 0.235.0(확장 0.305.94)을 새 프로필로 열어 확인했다. 설치 파일 SHA-256은 7814f6413cc45cbb4030522ab84f3e441a6b8dacda04679e6ea1eb64f3305f43이다.

- Database 모드에서 Settings > Menus and Toolbars를 열면 트리 위에 Add…, 연필, 위, 아래, 구분선, 휴지통, 되돌리기 단추와 거르기 칸이 있고 그 아래 한 트리가 있다. 처음에는 Main Menu가 골라져 있고 맨 위 묶음 21개가 DataGrip 원본 순서다. Main Menu, Main Toolbar, Quick Actions Popup Toolbar 외에는 흐리게 비활성이다.
- Java 모드로 바꾸면 맨 위 묶음이 IntelliJ IDEA 원본 21개(Floating Code Toolbar Web, VCS Local Changes Toolbar 포함)로 바뀐다.
- Main Menu를 고르고 오른쪽 화살표로 펴고, View를 고르고 다시 오른쪽 화살표로 펴면 View 아래 동작이 나온다. Recent Changes를 고르고 Remove, Apply를 누르자 "1 changes applied."가 나오고 트리에서 빠졌다. 실제 Main Menu 단추로 연 View 메뉴에도 Recent Changes가 없었고, 그 뒤 창이 한 번 다시 열린 뒤에도 빠진 상태였다.
- Main Toolbar > Right를 펴면 Run SQL, Search Everywhere, Settings, Check for Updates가 있다. Right를 고르고 Add…에서 Query History를 누른 뒤 OK를 누르자 머리줄 Run SQL 다음에 Query History 단추가 생겼다.
- Quick Actions Popup Toolbar를 펴면 Load Full Cell(비활성), Related Rows, Open URL, Open File URI가 있다. 설정 트리에 따로 된 Quick Actions Popup Toolbar 페이지는 없다.
- Query Execution의 Execute 설정은 이름 끝 쌍점이 하나씩이고, 세 선택 상자가 같은 x 위치(868px)에 213px 너비로 맞는다.

설치본에서 찾은 문제(0.236.0에서 고침):

- Add…, Edit Icon…, Restore Actions…가 여는 작은 창이 500px 트리 아래에 붙어 페이지를 내려야 보였다.
- Query Execution의 선택 상자 너비 규칙이 Open results in new tab 체크 상자에도 걸려 체크 상자가 넓은 흰 상자로 보였다.
- 새 프로필에서 처음 몇 분 사이에 창이 한 번 다시 열리며 Import Settings 화면이 다시 나왔다(0.234.0 확인 때도 한 번 있었다). Menus and Toolbars 변경과는 관계없고 따로 조사한다.
