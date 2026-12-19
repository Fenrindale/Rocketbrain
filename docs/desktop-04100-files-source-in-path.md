# Desktop 0.410.0: New > Data Source in Path in the Files window

DataGrip 모드 Files 창의 폴더와 파일 메뉴에서 New ▸ Data Source in Path가 켜지고, 누르면 New Data Source 창이 그 줄의 폴더를 기준으로 열린다. Alt+Insert New 목록의 같은 줄도 켜진다.

## 원본에서 본 것

2026-12-20에 DataGrip 2026.3 격리 프로젝트 grid-observe에서 보았다.

- Files 창 reports 폴더 메뉴의 New ▸: SQL File, 구분선, File, Scratch File(Ctrl+Alt+Shift+Insert), Directory, Markdown File, 구분선, Data Source in Path.
- Data Source in Path를 누르니 "New Data Source" 창이 열렸다. Path 칸에 new_file이 선택되어 있었고, 그 오른쪽에 … 단추와 위아래 화살표, 아래에 빈 Driver 목록, OK와 Cancel이 있었다. File ▸ New ▸ Data Source in Path로 여는 창과 같다.
- … 단추는 "Select Database Location" 파일 선택 창을 열었다. 어느 폴더에서 열리는지는 읽지 못했고, 취소로 닫았다. New Data Source 창도 Cancel로 닫았다.

## 바뀐 것

- desktop/workbench/rocketbrainTitlebarMenu.ts: Files 창 파일과 폴더 메뉴의 New ▸ Data Source in Path에 `rocketbrain.desktop.newSourceInPath`를 단다. 이 명령은 0.309.0부터 File ▸ New에 있던 것이다.
- src/project-new-elements.js: Alt+Insert New 목록의 Data Source in Path를 켜고, 고르면 같은 창을 연다.

## 원본과 다른 점과 내가 정한 것

- 창의 기준 폴더는 Files 창에서 고른 줄의 폴더다(파일이면 그 파일이 있는 폴더). File ▸ New에서 쓰는 규칙과 같다. 원본의 파일 선택 창이 어디서 열리는지는 보지 못했다.
- 파일 줄 메뉴의 같은 줄은 원본에서 따로 누르지 않았다. 폴더 줄과 같은 창을 연다고 정했다.

## 시험

- test/db-files-source-in-path.test.js: Files 창 파일과 폴더 메뉴의 New ▸ Data Source in Path가 그 명령으로 켜지는 것.
- test/project-new-elements.test.js: New 목록의 줄이 켜져 있고, 고르면 Files 줄의 폴더로 창을 여는 것.

## 설치본 결과

설치본 확인 전.
