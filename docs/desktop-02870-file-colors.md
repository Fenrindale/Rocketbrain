# Desktop 0.287.0 File Colors

File Colors와 Notifications 설정 페이지가 두 모드에 있다. File Colors는 원본처럼 색 이름과 범위 목록을 쓰고, 편집기 탭 전부와 Project·Files 트리의 줄을 칠한다. Project 머리글의 고른 탭은 둥근 상자다. Project 트리에서 파일을 더블클릭하면 다시 열린다.

## 원본 기록

- File Colors 페이지
  - `orig-idea/settings-file-colors-0286.png`, `orig-dg/settings-file-colors-0227.png`: 두 원본의 배치가 같다. 새 프로젝트의 줄은 IntelliJ IDEA가 Non-Project Files(Yellow)와 Tests(Green), DataGrip이 Non-Project Files(Yellow) 하나다.
  - `orig-idea/settings-file-colors-add-0286.png`: Add는 Project Files, All, Non-Project Files, Scratches and Consoles, Production, Tests, Markdown, Open Files를 보인다. 이미 줄이 있는 범위도 다시 나온다. DataGrip(`orig-dg/settings-file-colors-add-0287.png`)은 All, Non-Project Files, Scratches and Consoles, Markdown, Open Files다.
  - `orig-idea/settings-file-colors-add-colors-0286.png`: 범위마다 옆에 Blue, Gray, Green, Orange, Rose, Violet, Yellow, Custom이 열린다. Color 칸의 목록(`-color-popup-0286.png`)도 같고 줄마다 제 색으로 칠해져 있다.
  - `orig-idea/settings-file-colors-custom-0287.png`: Custom은 Choose scope color 창을 연다. 취소하면 줄이 늘지 않는다.
  - `orig-idea/settings-file-colors-off-0287.png`: Enable file colors를 끄면 나머지 두 상자가 체크를 둔 채 흐려지고 표와 Add는 그대로다.
- 편집기 탭
  - `orig-idea/editor-tab-colors-0287.png`, `editor-tab-colors-2-0287.png`: 고른 탭뿐 아니라 풀린 탭도 칠한다. 초점이 편집기에 있는 고른 탭만 제 색이고 나머지는 약 40%로 옅다.
  - `orig-idea/editor-tab-outside-0287.png`: 프로젝트 밖 파일의 탭은 Yellow다. 스크래치의 탭은 칠하지 않는다.
- Project 보기
  - `orig-idea/project-view-colors-tests-0286.png`: 테스트 소스 루트(`src/test/java`)와 그 아래 줄을 트리 폭 전체로 칠한다. 위의 `src/test`는 칠하지 않는다.
  - `orig-idea/project-view-library-rows-0287.png`: External Libraries와 라이브러리 이름 줄은 칠하지 않고, 라이브러리 루트 jar부터 그 아래 줄은 Yellow다.
  - `orig-idea/project-view-scratch-colors-0287.png`: 스크래치 줄은 칠하지 않는다.
- Notifications: `orig-idea/settings-notifications-0228.png`, `orig-dg/settings-notifications-0228.png`. 두 원본의 배치가 같다.
- Project 머리글: `orig-idea/project-group-tabs-off-0285.png`. 고른 탭은 이름 양옆 8px의 둥근 상자이고 굵지 않다.

- Project 트리에서 열기
  - 파일을 한 번 누르면 선택만 되고 더블클릭하면 편집기에 초점이 가며 열린다.
  - `orig-idea/project-single-click-on-0287.png`: Open Files with Single Click을 켜면 한 번 누르거나 방향키로 옮긴 파일이 열리고 초점은 트리에 남는다. 관찰 뒤 껐다.

관찰하느라 IntelliJ IDEA의 격리 프로젝트에 테스트 클래스와 스크래치, 작은 라이브러리 프로젝트를 더했다가 모두 지웠다. 원본의 설정은 저장하지 않고 Escape로 닫았다.

## 바꾼 것

- File Colors 페이지를 새 파일 `desktop/workbench/rocketbrainFileColors.ts`로 옮기고 두 모드에 둔다.
  - 모드마다 원본의 첫 줄로 시작하고 줄을 따로 저장한다.
  - Add가 범위 목록과 색 목록을 나란히 연다. Settings › Scopes의 범위가 그 뒤에 붙는다. 방향키, Enter, Escape로도 고른다.
  - Color 칸은 색 이름 목록이고 제 색으로 칠해진다. Custom은 색 고르기를 열고, 고르지 않고 닫으면 바뀌지 않는다.
  - Use in project view를 켜고 끌 수 있다.
- `src/file-colors.js`: 탭과 트리 줄이 목록의 어느 범위에 먼저 드는지 답한다. 범위, 소스 루트, 열린 파일이 바뀌면 다시 묻게 한다.
- `desktop/file-color-rows.cjs`: Code OSS의 트리와 편집기 탭 그리기가 줄과 탭에 파일 주소를 적어 넘기게 한다. 전에는 활성 탭 하나만 칠했다.
- Notifications 페이지를 IntelliJ IDEA 모드에도 두고, Display balloon notifications를 끄면 두 모드에서 풍선 알림을 숨긴다.
- Project 트리의 파일과 스크래치를 더블클릭으로 연다. 0.201.0부터 Code OSS가 더블클릭을 한 번만 알리는데 Project 보기는 두 번을 기다려, 0.286.0까지 IntelliJ IDEA 모드에서 더블클릭해도 열리지 않았다(Enter로는 열렸다). Open Files with Single Click은 누른 줄과 방향키로 옮긴 줄을 트리에 초점을 둔 채 연다.
- 설정 창의 빈 체크 상자와 빈 Database Explorer의 스크롤 막대가 어두운 테마에서 어둡다.
- Project 머리글의 고른 탭을 둥근 상자로 그리고, Show Hidden Tabs의 ⌄를 머리글 단추와 같은 아이콘으로 바꾼다.

## 시험

- `test/file-colors.test.js`(새 시험): 테스트 소스 루트와 그 위 폴더, 라이브러리, 프로젝트 밖 파일, 스크래치, 이름 있는 범위, 열린 파일의 판정과 다시 묻는 때.
- `test/file-color-rows.test.js`(새 시험): 트리와 탭 그리기에 더한 줄. 고정한 Code OSS 1.143.1 소스 두 파일에도 적용해 문법을 확인했다.
- `test/desktop-file-colors-settings.test.js`(다시 씀): 두 모드의 첫 줄, Add와 색 목록, 키보드, 순서, Custom, 탭과 줄의 색, 확장이 늦게 켜질 때, Notifications. 브라우저에서 줄과 탭의 실제 색을 잰다.
- `test/project-window.test.js`, `test/desktop-project-row-follow.test.js`(새 시험): 더블클릭으로 열기와 Open Files with Single Click.
- `test/desktop-settings-catalog.test.js`: 설정 트리의 순서와 0.287.0 전에 저장한 File Colors를 읽는 것.
- `test/desktop-project-view-layout.test.js`: 고른 Project 탭의 상자.

## 설치본 결과

(설치본 검사 뒤 적는다.)

## 남은 차이

- Share through VCS는 흐리게 두고 동작하지 않는다.
- Custom은 Code OSS의 색 고르기를 쓴다. 원본은 색상환 창이다. 원본에서 직접 고른 색의 줄 이름이 어떻게 보이는지는 저장하지 않아 보지 못했다.
- Notifications의 알림 묶음 목록은 비어 있다. Rocketbrain에는 알림 묶음이 없다.
- Project 보기에서 고른 줄과 마우스를 올린 줄은 범위 색 대신 선택 색을 쓴다.
- Production과 Tests는 Java 모듈의 소스 루트만 본다.
- IntelliJ IDEA의 TODO Scope Based ... 단추는 따로 된 Scopes 창이 아니라 설정 창의 Scopes 페이지를 연다.
